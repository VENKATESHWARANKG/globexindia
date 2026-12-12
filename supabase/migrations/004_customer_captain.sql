-- Customer and truck captain portals on the business schema.
--
-- Run once after 003_finance.sql. Safe to run again.
--
-- Customers and captains sign in to Supabase Auth with their mobile number and
-- a password (Authentication > Sign In / Providers > Phone, with phone
-- confirmation switched off: no SMS is sent). The number is NOT verified, so
-- the first person to register a number owns it. Switch phone confirmation on,
-- with an SMS provider, to verify numbers by OTP later; nothing here changes.
--
-- A customer is the party row with that mobile number; a captain is the
-- transporter row with it. Neither can read or write any table. Everything
-- they do goes through the cust_* and cap_* functions below, which only ever
-- touch the caller's own records:
--
--   Customer  cust_me, cust_save_details, cust_book, cust_bookings, cust_cancel
--   Captain   cap_me, cap_register, cap_update_profile, cap_vehicles,
--             cap_add_vehicle, cap_loads, cap_accept_load, cap_advance_trip,
--             cap_trips, cap_notes, cap_add_note, cap_delete_note
--
-- Bookings are shipment rows, so they appear on the company portal's Trips
-- page, and a trip a captain accepts or moves on shows there straight away.

-- ------------------------------------------------------------------ Columns

ALTER TABLE transporter ADD COLUMN IF NOT EXISTS kyc_status VARCHAR(10) NOT NULL DEFAULT 'PENDING';
DO $$ BEGIN
    ALTER TABLE transporter ADD CONSTRAINT ck_transporter_kyc CHECK (kyc_status IN ('PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS ix_party_mobile       ON party (mobile_number);
CREATE INDEX IF NOT EXISTS ix_transporter_mobile ON transporter (mobile_number);

-- A captain's own expense and document notes. The office does not see them.
CREATE TABLE IF NOT EXISTS captain_note (
    note_id        BIGSERIAL    PRIMARY KEY,
    mobile_number  VARCHAR(10)  NOT NULL,
    kind           VARCHAR(10)  NOT NULL CHECK (kind IN ('EXPENSE', 'DOCUMENT')),
    data           JSONB        NOT NULL CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 4000),
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_captain_note_owner ON captain_note (mobile_number, kind, note_id);
ALTER TABLE captain_note ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON captain_note FROM anon, authenticated;

-- ------------------------------------------------------------------ Sign-in

-- Anyone can now create a Supabase Auth account with a mobile number, so a
-- staff account must have a real email: an empty one never matches.
CREATE OR REPLACE FUNCTION portal_user() RETURNS SETOF app_user
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM app_user
    WHERE COALESCE(auth.jwt() ->> 'email', '') <> '' AND lower(email) = lower(auth.jwt() ->> 'email') AND is_active
$$;

/** The signed-in mobile number as 10 digits (the Auth phone is 91XXXXXXXXXX), or NULL. */
CREATE OR REPLACE FUNCTION portal_mobile() RETURNS TEXT
LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN d ~ '^[6-9][0-9]{9}$' THEN d END
    FROM (SELECT right(regexp_replace(COALESCE(auth.jwt() ->> 'phone', ''), '[^0-9]', '', 'g'), 10) AS d) s
$$;

/** The signed-in mobile number, or an error when there is none. */
CREATE OR REPLACE FUNCTION portal_need_mobile() RETURNS TEXT
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v TEXT := portal_mobile();
BEGIN
    IF v IS NULL THEN RAISE EXCEPTION 'Please sign in first.'; END IF;
    RETURN v;
END $$;

/** Trimmed text from a form value, NULL when empty, cut to p_max characters. */
CREATE OR REPLACE FUNCTION portal_text(p_value TEXT, p_max INT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$ SELECT NULLIF(left(btrim(COALESCE(p_value, '')), p_max), '') $$;

-- -------------------------------------------------------------------- Trips

/** A trip with its names and places looked up: the shape every portal shows. */
CREATE OR REPLACE FUNCTION portal_trip_view(p_shipment BIGINT) RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object(
        'id', s.shipment_id, 'trip_no', s.shipment_no, 'date', s.shipment_date, 'status', s.status,
        'customer', COALESCE(p.party_name, '-'),
        'from', COALESCE(fa.city, b.city, '-'), 'to', COALESCE(ta.city, '-'),
        'goods', s.goods_description, 'weight_t', s.total_weight_kg / 1000,
        'truck_needed', s.required_vehicle_type, 'distance_km', s.distance_km, 'freight', COALESCE(s.freight_amount, 0),
        'vehicle_number', v.vehicle_number, 'driver_name', d.driver_name, 'transporter_name', t.transporter_name,
        'dispatched_at', s.dispatched_at, 'expected_at', s.expected_at, 'delivered_at', s.delivered_at)
    FROM shipment s
    LEFT JOIN party p          ON p.party_id = COALESCE(s.to_party_id, s.from_party_id)
    LEFT JOIN party_address fa ON fa.address_id = s.from_address_id
    LEFT JOIN party_address ta ON ta.address_id = s.to_address_id
    LEFT JOIN branch b         ON b.branch_id = s.branch_id
    LEFT JOIN vehicle v        ON v.vehicle_id = s.vehicle_id
    LEFT JOIN driver d         ON d.driver_id = s.driver_id
    LEFT JOIN transporter t    ON t.transporter_id = s.transporter_id
    WHERE s.shipment_id = p_shipment
$$;

/** Next free trip number for a branch, like CHN/SH/26-27/0007 (the year is today's financial year). */
CREATE OR REPLACE FUNCTION portal_next_trip_no(p_branch BIGINT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
    v_code   TEXT;
    v_month  INT;
    v_year   INT;
    v_prefix TEXT;
    v_last   INT;
BEGIN
    SELECT b.branch_code, COALESCE(c.fy_start_month, 4) INTO v_code, v_month
    FROM branch b JOIN company c ON c.company_id = b.company_id WHERE b.branch_id = p_branch;
    v_year := EXTRACT(YEAR FROM CURRENT_DATE)::INT - CASE WHEN EXTRACT(MONTH FROM CURRENT_DATE) < v_month THEN 1 ELSE 0 END;
    v_prefix := COALESCE(v_code, 'GE') || '/SH/' || to_char(v_year % 100, 'FM00') || '-' || to_char((v_year + 1) % 100, 'FM00') || '/';
    -- One booking at a time per branch, so two customers never get the same number.
    PERFORM pg_advisory_xact_lock(hashtext('portal_trip_no'), p_branch::INT);
    SELECT COALESCE(max(substr(shipment_no, length(v_prefix) + 1)::INT), 0) INTO v_last
    FROM shipment WHERE left(shipment_no, length(v_prefix)) = v_prefix AND substr(shipment_no, length(v_prefix) + 1) ~ '^[0-9]{1,9}$';
    RETURN v_prefix || lpad((v_last + 1)::TEXT, 4, '0');
END $$;

/** The party's address with this city and line, added as a shipping address when it is new. */
CREATE OR REPLACE FUNCTION portal_address_id(p_party BIGINT, p_line TEXT, p_city TEXT) RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
    v_id BIGINT;
BEGIN
    SELECT address_id INTO v_id FROM party_address
    WHERE party_id = p_party AND lower(btrim(COALESCE(city, ''))) = lower(p_city)
      AND lower(btrim(COALESCE(address_line1, ''))) = lower(COALESCE(p_line, ''))
    ORDER BY address_id LIMIT 1;
    IF v_id IS NULL THEN
        INSERT INTO party_address (party_id, address_type, address_line1, city, is_default)
        VALUES (p_party, 'SHIPPING', p_line, p_city, false) RETURNING address_id INTO v_id;
    END IF;
    RETURN v_id;
END $$;

-- ================================================================= Customer

/** The signed-in customer's party_id, or NULL until their details are saved. */
CREATE OR REPLACE FUNCTION cust_party_id() RETURNS BIGINT
LANGUAGE sql STABLE AS $$
    SELECT party_id FROM party
    WHERE mobile_number = portal_mobile() AND party_type <> 'SUPPLIER' ORDER BY party_id LIMIT 1
$$;

/** The signed-in customer's details, or NULL until they have been filled in. */
CREATE OR REPLACE FUNCTION cust_me() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('party_id', p.party_id, 'party_code', p.party_code, 'party_name', p.party_name,
        'contact_person', p.contact_person, 'email', p.email, 'tax_number', p.tax_number,
        'city', COALESCE((SELECT a.city FROM party_address a WHERE a.party_id = p.party_id AND a.is_default ORDER BY a.address_id LIMIT 1), ''))
    FROM party p WHERE p.party_id = cust_party_id()
$$;

/** Creates the customer on first use, or updates their details. Returns cust_me(). */
CREATE OR REPLACE FUNCTION cust_save_details(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_mobile TEXT   := portal_need_mobile();
    v_party  BIGINT := cust_party_id();
    v_name   TEXT   := portal_text(p ->> 'party_name', 200);
    v_person TEXT   := portal_text(p ->> 'contact_person', 150);
    v_city   TEXT   := portal_text(p ->> 'city', 100);
    v_email  TEXT   := lower(portal_text(p ->> 'email', 150));
    v_tax    TEXT   := upper(portal_text(p ->> 'tax_number', 30));
    v_addr   BIGINT;
    v_no     INT;
BEGIN
    IF v_name IS NULL THEN RAISE EXCEPTION 'Enter your company name.'; END IF;
    IF v_person IS NULL THEN RAISE EXCEPTION 'Enter the contact person.'; END IF;
    IF v_city IS NULL THEN RAISE EXCEPTION 'Enter your city.'; END IF;
    IF v_email IS NOT NULL AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN RAISE EXCEPTION 'Enter a valid email address.'; END IF;
    IF v_tax IS NOT NULL AND v_tax !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' THEN RAISE EXCEPTION 'Enter a valid 15-character GSTIN.'; END IF;

    IF v_party IS NULL THEN
        PERFORM pg_advisory_xact_lock(hashtext('portal_party_code'));
        SELECT COALESCE(max(substr(party_code, 2)::INT), 0) + 1 INTO v_no FROM party WHERE party_code ~ '^C[0-9]{1,9}$';
        INSERT INTO party (party_code, party_type, party_name, contact_person, mobile_number, email, tax_number,
                           tax_registration, credit_limit, credit_days, home_branch_id, is_active)
        VALUES ('C' || lpad(v_no::TEXT, 4, '0'), 'CUSTOMER', v_name, v_person, v_mobile, v_email, v_tax,
                CASE WHEN v_tax IS NULL THEN 'UNREGISTERED' ELSE 'REGULAR' END, 0, 0,
                (SELECT branch_id FROM branch WHERE is_head_office ORDER BY branch_id LIMIT 1), true)
        RETURNING party_id INTO v_party;
    ELSE
        UPDATE party SET party_name = v_name, contact_person = v_person, email = v_email, tax_number = v_tax WHERE party_id = v_party;
    END IF;

    SELECT address_id INTO v_addr FROM party_address WHERE party_id = v_party AND is_default ORDER BY address_id LIMIT 1;
    IF v_addr IS NULL THEN
        INSERT INTO party_address (party_id, address_type, city, is_default) VALUES (v_party, 'BILLING', v_city, true);
    ELSE
        UPDATE party_address SET city = v_city WHERE address_id = v_addr;
    END IF;
    RETURN cust_me();
END $$;

/** Books a trip. It appears on the company Trips page as planned, waiting for a truck. Returns the trip. */
CREATE OR REPLACE FUNCTION cust_book(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_party  BIGINT;
    v_branch BIGINT;
    v_from   TEXT    := portal_text(p #>> '{from,city}', 100);
    v_to     TEXT    := portal_text(p #>> '{to,city}', 100);
    v_fline  TEXT    := portal_text(p #>> '{from,line}', 200);
    v_tline  TEXT    := portal_text(p #>> '{to,line}', 200);
    v_type   TEXT    := portal_text(p ->> 'vehicle_type', 20);
    v_weight NUMERIC := (p ->> 'weight_kg')::NUMERIC;
    v_date   DATE    := (p ->> 'pickup_date')::DATE;
    v_id     BIGINT;
BEGIN
    PERFORM portal_need_mobile();
    v_party := cust_party_id();
    IF v_party IS NULL THEN RAISE EXCEPTION 'Please add your company details first.'; END IF;
    IF NOT (SELECT is_active FROM party WHERE party_id = v_party) THEN RAISE EXCEPTION 'Your account has been switched off. Please contact the office.'; END IF;
    IF v_from IS NULL OR v_to IS NULL THEN RAISE EXCEPTION 'Enter the pickup and delivery cities.'; END IF;
    IF lower(v_from) = lower(v_to) AND lower(COALESCE(v_fline, '')) = lower(COALESCE(v_tline, '')) THEN RAISE EXCEPTION 'The pickup and delivery addresses are the same.'; END IF;
    IF v_date IS NULL OR v_date < CURRENT_DATE - 1 THEN RAISE EXCEPTION 'Choose a pickup date from today onwards.'; END IF;
    IF v_date > CURRENT_DATE + 365 THEN RAISE EXCEPTION 'Choose a pickup date within the next year.'; END IF;
    IF v_weight IS NULL OR v_weight <= 0 OR v_weight > 1000000 THEN RAISE EXCEPTION 'Enter the weight in tonnes.'; END IF;
    IF v_type IS NOT NULL AND v_type NOT IN ('TRUCK', 'TRAILER', 'CONTAINER', 'MINI_TRUCK', 'TEMPO', 'VAN') THEN RAISE EXCEPTION 'Choose a truck type from the list.'; END IF;
    IF (SELECT count(*) FROM shipment WHERE to_party_id = v_party AND status = 'PLANNED') >= 50 THEN
        RAISE EXCEPTION 'You have many bookings waiting already. Please call the office to add more.';
    END IF;

    SELECT branch_id INTO v_branch FROM branch ORDER BY is_head_office DESC, branch_id LIMIT 1;
    IF v_branch IS NULL THEN RAISE EXCEPTION 'Bookings are not open yet. Please contact the office.'; END IF;

    INSERT INTO shipment (shipment_no, shipment_date, shipment_type, branch_id, from_party_id, from_address_id, to_party_id, to_address_id,
                          total_weight_kg, freight_amount, freight_paid_by, goods_description, required_vehicle_type, source, status, remarks)
    VALUES (portal_next_trip_no(v_branch), v_date, 'CUSTOMER_DELIVERY', v_branch,
            v_party, portal_address_id(v_party, v_fline, v_from), v_party, portal_address_id(v_party, v_tline, v_to),
            v_weight, 0, 'CUSTOMER', portal_text(p ->> 'goods', 200), v_type, 'CUSTOMER', 'PLANNED', portal_text(p ->> 'remarks', 500))
    RETURNING shipment_id INTO v_id;
    RETURN portal_trip_view(v_id);
END $$;

/** Every trip for the signed-in customer, newest first. */
CREATE OR REPLACE FUNCTION cust_bookings() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(portal_trip_view(s.shipment_id) ORDER BY s.shipment_id DESC), '[]'::JSONB)
    FROM shipment s, (SELECT cust_party_id() AS id) me
    WHERE me.id IS NOT NULL AND (s.to_party_id = me.id OR s.from_party_id = me.id)
$$;

/** A booking can be cancelled until loading starts. */
CREATE OR REPLACE FUNCTION cust_cancel(p_trip BIGINT) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
    v_party  BIGINT := cust_party_id();
    v_status shipment_status_enum;
BEGIN
    SELECT status INTO v_status FROM shipment
    WHERE shipment_id = p_trip AND v_party IS NOT NULL AND (to_party_id = v_party OR from_party_id = v_party) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found.'; END IF;
    IF v_status <> 'PLANNED' THEN RAISE EXCEPTION 'This trip has already started. Please call the office to change it.'; END IF;
    UPDATE shipment SET status = 'CANCELLED' WHERE shipment_id = p_trip;
END $$;

-- ============================================================ Truck captain

/** The signed-in captain's transporter_id, or NULL before registration. */
CREATE OR REPLACE FUNCTION cap_id() RETURNS BIGINT
LANGUAGE sql STABLE AS $$
    SELECT transporter_id FROM transporter WHERE mobile_number = portal_mobile() ORDER BY transporter_id LIMIT 1
$$;

/** The signed-in captain's transporter_id; an error before registration or when switched off. */
CREATE OR REPLACE FUNCTION cap_need() RETURNS BIGINT
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v_id BIGINT;
BEGIN
    PERFORM portal_need_mobile();
    v_id := cap_id();
    IF v_id IS NULL THEN RAISE EXCEPTION 'Please complete your registration first.'; END IF;
    IF NOT (SELECT is_active FROM transporter WHERE transporter_id = v_id) THEN RAISE EXCEPTION 'Your account has been switched off. Please contact the office.'; END IF;
    RETURN v_id;
END $$;

/** The signed-in captain's profile, or NULL before registration. */
CREATE OR REPLACE FUNCTION cap_me() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('transporter_id', t.transporter_id, 'business_name', t.transporter_name,
        'owner_name', COALESCE(t.contact_person, t.transporter_name), 'mobile_number', t.mobile_number,
        'address', t.address, 'tax_number', t.tax_number, 'kyc_status', t.kyc_status, 'is_active', t.is_active)
    FROM transporter t WHERE t.transporter_id = cap_id()
$$;

/** Adds a hired truck for a fleet company. The number arrives cleaned, like TN-09-AB-1234. Returns the vehicle. */
CREATE OR REPLACE FUNCTION cap_new_vehicle(p_transporter BIGINT, p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_number   TEXT    := upper(portal_text(p ->> 'vehicle_number', 20));
    v_type     TEXT    := portal_text(p ->> 'vehicle_type', 20);
    v_capacity NUMERIC := (p ->> 'capacity_kg')::NUMERIC;
    v_row      vehicle;
BEGIN
    IF v_number IS NULL OR v_number !~ '^([A-Z]{2}-[0-9]{2}(-[A-Z]{1,3})?-[0-9]{4}|[0-9]{2}-BH-[0-9]{4}-[A-Z]{1,2})$' THEN
        RAISE EXCEPTION 'Enter a valid vehicle number, for example TN-09-AB-1234.';
    END IF;
    IF v_type IS NULL OR v_type NOT IN ('TRUCK', 'TRAILER', 'CONTAINER', 'MINI_TRUCK', 'TEMPO', 'VAN') THEN RAISE EXCEPTION 'Choose a vehicle type.'; END IF;
    IF v_capacity IS NOT NULL AND (v_capacity <= 0 OR v_capacity > 200000) THEN RAISE EXCEPTION 'Enter the capacity in tonnes.'; END IF;
    IF EXISTS (SELECT 1 FROM vehicle WHERE vehicle_number = v_number) THEN
        RAISE EXCEPTION 'Vehicle % is already registered. Please contact the office if this is your truck.', v_number;
    END IF;
    IF (SELECT count(*) FROM vehicle WHERE transporter_id = p_transporter) >= 200 THEN RAISE EXCEPTION 'Please call the office to add more trucks.'; END IF;
    INSERT INTO vehicle (vehicle_number, vehicle_type, make_model, ownership, transporter_id, capacity_kg, fuel_type, is_active)
    VALUES (v_number, v_type, portal_text(p ->> 'make_model', 100), 'HIRED', p_transporter, v_capacity, 'DIESEL', true)
    RETURNING * INTO v_row;
    RETURN to_jsonb(v_row);
END $$;

/** Registers the signed-in mobile number as a fleet company with its first truck. Returns cap_me(). */
CREATE OR REPLACE FUNCTION cap_register(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_mobile TEXT := portal_need_mobile();
    v_owner  TEXT := portal_text(p ->> 'owner_name', 100);
    v_addr   TEXT := portal_text(p ->> 'address', 250);
    v_tax    TEXT := upper(portal_text(p ->> 'tax_number', 30));
    v_id     BIGINT;
BEGIN
    IF cap_id() IS NOT NULL THEN RAISE EXCEPTION 'You are already registered.'; END IF;
    IF v_owner IS NULL THEN RAISE EXCEPTION 'Enter your full name.'; END IF;
    IF v_addr IS NULL THEN RAISE EXCEPTION 'Enter your address.'; END IF;
    IF v_tax IS NOT NULL AND v_tax !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' THEN RAISE EXCEPTION 'Enter a valid 15-character GSTIN.'; END IF;
    INSERT INTO transporter (transporter_name, tax_number, contact_person, mobile_number, address, is_active)
    VALUES (COALESCE(portal_text(p ->> 'business_name', 150), v_owner), v_tax, v_owner, v_mobile, v_addr, true)
    RETURNING transporter_id INTO v_id;
    -- A bad truck number raises here and undoes the registration with it.
    PERFORM cap_new_vehicle(v_id, p);
    RETURN cap_me();
END $$;

CREATE OR REPLACE FUNCTION cap_update_profile(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_id    BIGINT := cap_need();
    v_owner TEXT   := portal_text(p ->> 'owner_name', 100);
    v_addr  TEXT   := portal_text(p ->> 'address', 250);
    v_tax   TEXT   := upper(portal_text(p ->> 'tax_number', 30));
BEGIN
    IF v_owner IS NULL THEN RAISE EXCEPTION 'Enter your full name.'; END IF;
    IF v_addr IS NULL THEN RAISE EXCEPTION 'Enter your address.'; END IF;
    IF v_tax IS NOT NULL AND v_tax !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' THEN RAISE EXCEPTION 'Enter a valid 15-character GSTIN.'; END IF;
    UPDATE transporter SET contact_person = v_owner, transporter_name = COALESCE(portal_text(p ->> 'business_name', 150), v_owner),
                           address = v_addr, tax_number = v_tax
    WHERE transporter_id = v_id;
    RETURN cap_me();
END $$;

/** The signed-in captain's trucks. */
CREATE OR REPLACE FUNCTION cap_vehicles() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.vehicle_id), '[]'::JSONB)
    FROM vehicle v WHERE v.transporter_id = cap_id()
$$;

CREATE OR REPLACE FUNCTION cap_add_vehicle(p JSONB) RETURNS JSONB
LANGUAGE sql AS $$ SELECT cap_new_vehicle(cap_need(), p) $$;

/** Customer bookings that are waiting for a truck. */
CREATE OR REPLACE FUNCTION cap_loads() RETURNS JSONB
LANGUAGE plpgsql STABLE AS $$
BEGIN
    PERFORM cap_need();
    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t -> 'id', 'customer', t -> 'customer', 'from', t -> 'from', 'to', t -> 'to',
                   'goods', t -> 'goods', 'weight_t', t -> 'weight_t', 'truck', t -> 'truck_needed', 'distance_km', t -> 'distance_km',
                   'freight', t -> 'freight', 'pickup_date', t -> 'date') ORDER BY (t ->> 'id')::BIGINT), '[]'::JSONB)
        FROM (SELECT portal_trip_view(s.shipment_id) AS t FROM shipment s
              WHERE s.status = 'PLANNED' AND s.vehicle_id IS NULL AND s.transporter_id IS NULL) x);
END $$;

/** Takes a booking for one of the captain's trucks. The trip stays planned until loading starts. */
CREATE OR REPLACE FUNCTION cap_accept_load(p_load BIGINT, p_vehicle BIGINT) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
    v_me     BIGINT := cap_need();
    v_number TEXT;
BEGIN
    SELECT vehicle_number INTO v_number FROM vehicle WHERE vehicle_id = p_vehicle AND transporter_id = v_me FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose one of your trucks.'; END IF;
    PERFORM 1 FROM shipment WHERE shipment_id = p_load AND status = 'PLANNED' AND vehicle_id IS NULL AND transporter_id IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'That load is no longer available.'; END IF;
    IF EXISTS (SELECT 1 FROM shipment WHERE vehicle_id = p_vehicle AND status IN ('PLANNED', 'LOADING', 'IN_TRANSIT', 'UNLOADING')) THEN
        RAISE EXCEPTION '% is already on a trip. Deliver it first or choose another truck.', v_number;
    END IF;
    UPDATE shipment SET vehicle_id = p_vehicle, transporter_id = v_me WHERE shipment_id = p_load;
END $$;

/** Moves one of the captain's trips to its next status and adds the trip event. Returns the new status. */
CREATE OR REPLACE FUNCTION cap_advance_trip(p_trip BIGINT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
    v_me     BIGINT := cap_need();
    v_status shipment_status_enum;
    v_next   shipment_status_enum;
    v_event  shipment_event_enum;
BEGIN
    SELECT status INTO v_status FROM shipment WHERE shipment_id = p_trip AND transporter_id = v_me FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Trip not found.'; END IF;
    CASE v_status
        WHEN 'PLANNED'    THEN v_next := 'LOADING';    v_event := 'LOADING_STARTED';
        WHEN 'LOADING'    THEN v_next := 'IN_TRANSIT'; v_event := 'DISPATCHED';
        WHEN 'IN_TRANSIT' THEN v_next := 'UNLOADING';  v_event := 'UNLOADING_STARTED';
        WHEN 'UNLOADING'  THEN v_next := 'DELIVERED';  v_event := 'DELIVERED';
        ELSE RAISE EXCEPTION 'This trip is already closed.';
    END CASE;
    UPDATE shipment SET status = v_next,
        dispatched_at = CASE WHEN v_next = 'IN_TRANSIT' THEN COALESCE(dispatched_at, now()) ELSE dispatched_at END,
        delivered_at  = CASE WHEN v_next = 'DELIVERED'  THEN COALESCE(delivered_at, now())  ELSE delivered_at END
    WHERE shipment_id = p_trip;
    INSERT INTO shipment_event (shipment_id, event_type, event_time, loading_charges, remarks)
    VALUES (p_trip, v_event, now(), 0, 'Updated by the truck captain');
    RETURN v_next::TEXT;
END $$;

/** Every trip of the signed-in captain's fleet. */
CREATE OR REPLACE FUNCTION cap_trips() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(portal_trip_view(s.shipment_id) ORDER BY s.shipment_id), '[]'::JSONB)
    FROM shipment s WHERE s.transporter_id = cap_id()
$$;

-- ---- The captain's own notes: expenses and document details

CREATE OR REPLACE FUNCTION cap_notes(p_kind TEXT) RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(n.data || jsonb_build_object('id', n.note_id) ORDER BY n.note_id), '[]'::JSONB)
    FROM captain_note n WHERE n.mobile_number = portal_mobile() AND n.kind = p_kind
$$;

CREATE OR REPLACE FUNCTION cap_add_note(p_kind TEXT, p_data JSONB) RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
    v_mobile TEXT := portal_need_mobile();
    v_id     BIGINT;
BEGIN
    IF p_kind NOT IN ('EXPENSE', 'DOCUMENT') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'That could not be saved.'; END IF;
    IF pg_column_size(p_data) > 4000 THEN RAISE EXCEPTION 'That is too long to save. Please shorten the note.'; END IF;
    IF (SELECT count(*) FROM captain_note WHERE mobile_number = v_mobile AND kind = p_kind) >= 2000 THEN
        RAISE EXCEPTION 'You have reached the limit. Delete older entries to add more.';
    END IF;
    INSERT INTO captain_note (mobile_number, kind, data) VALUES (v_mobile, p_kind, p_data - 'id') RETURNING note_id INTO v_id;
    RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION cap_delete_note(p_id BIGINT) RETURNS VOID
LANGUAGE sql AS $$ DELETE FROM captain_note WHERE note_id = p_id AND mobile_number = portal_mobile() $$;

-- ================================================================= Security

DO $$
DECLARE
    f TEXT;
BEGIN
    -- Called from the browser by a signed-in customer or captain. They run as
    -- their owner (to read and write the tables) and only touch the caller's rows.
    FOREACH f IN ARRAY ARRAY['cust_me()', 'cust_save_details(jsonb)', 'cust_book(jsonb)', 'cust_bookings()', 'cust_cancel(bigint)',
                             'cap_me()', 'cap_register(jsonb)', 'cap_update_profile(jsonb)', 'cap_vehicles()', 'cap_add_vehicle(jsonb)',
                             'cap_loads()', 'cap_accept_load(bigint, bigint)', 'cap_advance_trip(bigint)', 'cap_trips()',
                             'cap_notes(text)', 'cap_add_note(text, jsonb)', 'cap_delete_note(bigint)'] LOOP
        EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public', f);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
    END LOOP;
    -- Internal helpers are not called from the browser.
    FOREACH f IN ARRAY ARRAY['portal_trip_view(bigint)', 'portal_next_trip_no(bigint)', 'portal_address_id(bigint, text, text)',
                             'cust_party_id()', 'cap_id()', 'cap_need()', 'cap_new_vehicle(bigint, jsonb)', 'portal_need_mobile()'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    END LOOP;
    REVOKE ALL ON FUNCTION portal_mobile(), portal_text(TEXT, INT) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION portal_mobile(), portal_text(TEXT, INT) TO authenticated;
END $$;
