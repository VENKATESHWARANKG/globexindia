-- Customer care: the Customer executive role and complaint tickets.
--
-- Run in the Supabase SQL editor after 004_customer_captain.sql. Safe to run
-- again. It adds:
--
--   1. The CUSTOMER_EXECUTIVE role for portal users (quote requests and
--      complaint tickets).
--   2. support_ticket: complaints raised in the customer and truck captain
--      portals, or added by staff for a phone call. Staff work them on the
--      company portal's Complaint tickets page.
--   3. cust_raise_ticket / cust_tickets and cap_raise_ticket / cap_tickets:
--      a customer or captain raises a ticket and reads their own, with the
--      office's reply. They never see anyone else's.

-- ------------------------------------------------------------------ 1. Role

-- The role check was added without a name in 002, so find it by what it checks.
DO $$
DECLARE
    c TEXT;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'app_user'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%TRIP_MANAGER%' LOOP
        EXECUTE format('ALTER TABLE app_user DROP CONSTRAINT %I', c);
    END LOOP;
END $$;
ALTER TABLE app_user ADD CONSTRAINT ck_app_user_role
    CHECK (role IN ('ADMIN', 'TRIP_MANAGER', 'CAPTAIN_MANAGER', 'FLEET_MANAGER', 'ACCOUNTANT', 'CUSTOMER_EXECUTIVE'));

-- --------------------------------------------------------------- 2. Tickets

CREATE TABLE IF NOT EXISTS support_ticket (
    ticket_id       BIGSERIAL     PRIMARY KEY,
    ticket_no       VARCHAR(20)   UNIQUE,                       -- TKT-0007, set by the trigger below
    raised_from     VARCHAR(10)   NOT NULL DEFAULT 'PHONE',
    raised_by_name  VARCHAR(150)  NOT NULL,
    mobile_number   VARCHAR(20)   NOT NULL,
    party_id        BIGINT        REFERENCES party (party_id),
    transporter_id  BIGINT        REFERENCES transporter (transporter_id),
    shipment_id     BIGINT        REFERENCES shipment (shipment_id),
    category        VARCHAR(10)   NOT NULL,
    priority        VARCHAR(10)   NOT NULL DEFAULT 'NORMAL',
    subject         VARCHAR(150)  NOT NULL,
    description     TEXT          NOT NULL,
    status          VARCHAR(12)   NOT NULL DEFAULT 'OPEN',
    assigned_to_id  BIGINT        REFERENCES app_user (user_id),
    resolution      TEXT,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    resolved_at     TIMESTAMPTZ,

    CONSTRAINT ck_ticket_from     CHECK (raised_from IN ('CUSTOMER', 'CAPTAIN', 'COMPANY', 'PHONE')),
    CONSTRAINT ck_ticket_category CHECK (category IN ('DELAY', 'DAMAGE', 'BILLING', 'STAFF', 'BOOKING', 'APP', 'OTHER')),
    CONSTRAINT ck_ticket_priority CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
    CONSTRAINT ck_ticket_status   CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED')),
    CONSTRAINT ck_ticket_text     CHECK (char_length(description) <= 2000 AND (resolution IS NULL OR char_length(resolution) <= 2000)),
    CONSTRAINT ck_ticket_reply    CHECK (status NOT IN ('RESOLVED', 'CLOSED') OR resolution IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_ticket_status      ON support_ticket (status, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_ticket_party       ON support_ticket (party_id);
CREATE INDEX IF NOT EXISTS ix_ticket_transporter ON support_ticket (transporter_id);

/** BEFORE INSERT: the ticket number always comes from the ticket's own id. */
CREATE OR REPLACE FUNCTION support_ticket_number() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.ticket_no := 'TKT-' || lpad(NEW.ticket_id::TEXT, 4, '0');
    NEW.created_at := COALESCE(NEW.created_at, now());
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS tr_ticket_number ON support_ticket;
CREATE TRIGGER tr_ticket_number BEFORE INSERT ON support_ticket FOR EACH ROW EXECUTE FUNCTION support_ticket_number();

-- Any active portal user can read and work tickets (which pages a user sees is
-- decided by their role in the portal). Customers and captains have no direct
-- access: they go through the functions below.
ALTER TABLE support_ticket ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS portal_staff ON support_ticket;
CREATE POLICY portal_staff ON support_ticket FOR ALL TO authenticated USING (portal_is_staff()) WITH CHECK (portal_is_staff());
REVOKE ALL ON support_ticket FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON support_ticket TO authenticated;
GRANT USAGE ON SEQUENCE support_ticket_ticket_id_seq TO authenticated;

-- ------------------------------------------- 3. Customer and captain portals

/** A ticket as the person who raised it sees it. */
CREATE OR REPLACE FUNCTION portal_ticket_view(p_ticket BIGINT) RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT jsonb_build_object('id', t.ticket_id, 'ticket_no', t.ticket_no, 'created_at', t.created_at, 'category', t.category,
        'subject', t.subject, 'description', t.description, 'status', t.status, 'resolution', t.resolution,
        'resolved_at', t.resolved_at, 'trip_no', s.shipment_no)
    FROM support_ticket t LEFT JOIN shipment s ON s.shipment_id = t.shipment_id
    WHERE t.ticket_id = p_ticket
$$;

/** Adds an open ticket after checking the form values. Returns its id. */
CREATE OR REPLACE FUNCTION portal_new_ticket(p_from TEXT, p_name TEXT, p_mobile TEXT, p_party BIGINT, p_transporter BIGINT, p_trip BIGINT, p JSONB)
RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE
    v_category TEXT := portal_text(p ->> 'category', 10);
    v_subject  TEXT := portal_text(p ->> 'subject', 150);
    v_text     TEXT := portal_text(p ->> 'description', 2000);
    v_id       BIGINT;
BEGIN
    IF v_category IS NULL OR v_category NOT IN ('DELAY', 'DAMAGE', 'BILLING', 'STAFF', 'BOOKING', 'APP', 'OTHER') THEN
        RAISE EXCEPTION 'Choose what the complaint is about.';
    END IF;
    IF v_subject IS NULL OR char_length(v_subject) < 5 THEN RAISE EXCEPTION 'Enter a short subject.'; END IF;
    IF v_text IS NULL OR char_length(v_text) < 10 THEN RAISE EXCEPTION 'Describe what went wrong.'; END IF;
    -- A person cannot flood the desk: at most 20 tickets still open at a time.
    IF (SELECT count(*) FROM support_ticket WHERE mobile_number = p_mobile AND status NOT IN ('RESOLVED', 'CLOSED')) >= 20 THEN
        RAISE EXCEPTION 'You already have many open complaints. Please wait for a reply or call the office.';
    END IF;
    INSERT INTO support_ticket (raised_from, raised_by_name, mobile_number, party_id, transporter_id, shipment_id, category, subject, description)
    VALUES (p_from, p_name, p_mobile, p_party, p_transporter, p_trip, v_category, v_subject, v_text)
    RETURNING ticket_id INTO v_id;
    RETURN v_id;
END $$;

/** A customer raises a ticket, optionally about one of their own trips. Returns the ticket. */
CREATE OR REPLACE FUNCTION cust_raise_ticket(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_mobile TEXT   := portal_need_mobile();
    v_party  BIGINT := cust_party_id();
    v_trip   BIGINT := NULLIF(p ->> 'trip_id', '')::BIGINT;
    v_name   TEXT;
BEGIN
    IF v_party IS NULL THEN RAISE EXCEPTION 'Please add your company details first.'; END IF;
    IF v_trip IS NOT NULL AND NOT EXISTS (SELECT 1 FROM shipment WHERE shipment_id = v_trip AND (to_party_id = v_party OR from_party_id = v_party)) THEN
        RAISE EXCEPTION 'Booking not found.';
    END IF;
    SELECT COALESCE(NULLIF(contact_person, ''), party_name) INTO v_name FROM party WHERE party_id = v_party;
    RETURN portal_ticket_view(portal_new_ticket('CUSTOMER', v_name, v_mobile, v_party, NULL, v_trip, p));
END $$;

/** The signed-in customer's own tickets, newest first. */
CREATE OR REPLACE FUNCTION cust_tickets() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(portal_ticket_view(t.ticket_id) ORDER BY t.ticket_id DESC), '[]'::JSONB)
    FROM support_ticket t, (SELECT cust_party_id() AS id) me
    WHERE me.id IS NOT NULL AND t.raised_from = 'CUSTOMER' AND t.party_id = me.id
$$;

/** A truck captain raises a ticket, optionally about one of their own trips. Returns the ticket. */
CREATE OR REPLACE FUNCTION cap_raise_ticket(p JSONB) RETURNS JSONB
LANGUAGE plpgsql AS $$
DECLARE
    v_mobile TEXT   := portal_need_mobile();
    v_me     BIGINT := cap_need();
    v_trip   BIGINT := NULLIF(p ->> 'trip_id', '')::BIGINT;
    v_name   TEXT;
BEGIN
    IF v_trip IS NOT NULL AND NOT EXISTS (SELECT 1 FROM shipment WHERE shipment_id = v_trip AND transporter_id = v_me) THEN
        RAISE EXCEPTION 'Trip not found.';
    END IF;
    SELECT COALESCE(NULLIF(contact_person, ''), transporter_name) INTO v_name FROM transporter WHERE transporter_id = v_me;
    RETURN portal_ticket_view(portal_new_ticket('CAPTAIN', v_name, v_mobile, NULL, v_me, v_trip, p));
END $$;

/** The signed-in captain's own tickets, newest first. */
CREATE OR REPLACE FUNCTION cap_tickets() RETURNS JSONB
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(jsonb_agg(portal_ticket_view(t.ticket_id) ORDER BY t.ticket_id DESC), '[]'::JSONB)
    FROM support_ticket t, (SELECT cap_id() AS id) me
    WHERE me.id IS NOT NULL AND t.raised_from = 'CAPTAIN' AND t.transporter_id = me.id
$$;

-- ----------------------------------------------------------------- Security

DO $$
DECLARE
    f TEXT;
BEGIN
    -- Called from the browser by a signed-in customer or captain. They run as
    -- their owner (to read and write the table) and only touch the caller's rows.
    FOREACH f IN ARRAY ARRAY['cust_raise_ticket(jsonb)', 'cust_tickets()', 'cap_raise_ticket(jsonb)', 'cap_tickets()'] LOOP
        EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public', f);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
    END LOOP;
    -- Internal helpers are not called from the browser.
    FOREACH f IN ARRAY ARRAY['portal_ticket_view(bigint)', 'portal_new_ticket(text, text, text, bigint, bigint, bigint, jsonb)'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    END LOOP;
END $$;
