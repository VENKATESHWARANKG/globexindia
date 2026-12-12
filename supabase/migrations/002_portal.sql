-- Company portal on the business schema (business_schema.pdf).
--
-- Run in the Supabase SQL editor after 000_business_schema.sql (new projects
-- only) and 001_quote_request.sql. Safe to run again. It does not change or remove any existing column or row; it adds:
--
--   1. app_user: staff who can sign in to the portal (Supabase Auth email),
--      their role and the pages they may open.
--   2. Columns the portal needs that the schema does not have (transport
--      bookings and won leads).
--   3. company_id and fy_id filled in automatically on insert. The portal works
--      for one company and never sends them.
--   4. Row level security: only active portal users can read or change data.
--      The public anon key keeps exactly one right: adding a website enquiry.
--
-- After running it, add the first admin (use your own email), and create the
-- same email under Authentication > Users with a password:
--
--   INSERT INTO app_user (full_name, username, email, role)
--   VALUES ('Your Name', 'admin', 'you@yourcompany.com', 'ADMIN');

-- ---------------------------------------------------------------- 1. Users

CREATE TABLE IF NOT EXISTS app_user (
    user_id            BIGSERIAL     PRIMARY KEY,
    full_name          VARCHAR(150)  NOT NULL,
    username           VARCHAR(60)   NOT NULL UNIQUE,
    email              VARCHAR(150)  NOT NULL UNIQUE CHECK (email = lower(email)),
    mobile_number      VARCHAR(20),
    employee_id        BIGINT        REFERENCES employee (employee_id),
    default_branch_id  BIGINT        REFERENCES branch (branch_id),
    role               VARCHAR(20)   NOT NULL DEFAULT 'TRIP_MANAGER'
                       CHECK (role IN ('ADMIN', 'TRIP_MANAGER', 'CAPTAIN_MANAGER', 'FLEET_MANAGER', 'ACCOUNTANT')),
    pages              TEXT[]        NOT NULL DEFAULT '{}',   -- page keys; ignored for ADMIN
    is_active          BOOLEAN       NOT NULL DEFAULT true,
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now()
);
-- The business schema already has an app_user table: add what the portal uses.
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS full_name VARCHAR(150) NOT NULL DEFAULT '';
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS role      VARCHAR(20)  NOT NULL DEFAULT 'TRIP_MANAGER'
    CHECK (role IN ('ADMIN', 'TRIP_MANAGER', 'CAPTAIN_MANAGER', 'FLEET_MANAGER', 'ACCOUNTANT'));
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS pages     TEXT[]       NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX IF NOT EXISTS ux_app_user_email ON app_user (lower(email));

-- The one company the portal works for. Its details are edited on the Company page.
INSERT INTO company (company_code, company_name)
SELECT 'GE', 'GlobeExpress' WHERE NOT EXISTS (SELECT 1 FROM company);

/** The signed-in portal user (matched on the verified Supabase Auth email), or no row. */
CREATE OR REPLACE FUNCTION portal_user() RETURNS SETOF app_user
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM app_user
    WHERE COALESCE(auth.jwt() ->> 'email', '') <> '' AND lower(email) = lower(auth.jwt() ->> 'email') AND is_active
$$;
CREATE OR REPLACE FUNCTION portal_is_staff() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM portal_user())
$$;
CREATE OR REPLACE FUNCTION portal_is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM portal_user() WHERE role = 'ADMIN')
$$;

-- --------------------------------------------------- 2. Columns the portal adds

-- A transport booking needs to know what is carried, on what truck, how far,
-- and who booked it.
ALTER TABLE shipment ADD COLUMN IF NOT EXISTS goods_description     VARCHAR(200);
ALTER TABLE shipment ADD COLUMN IF NOT EXISTS required_vehicle_type VARCHAR(20);
ALTER TABLE shipment ADD COLUMN IF NOT EXISTS distance_km           NUMERIC(8,1) CHECK (distance_km >= 0);
ALTER TABLE shipment ADD COLUMN IF NOT EXISTS source                VARCHAR(10) NOT NULL DEFAULT 'STAFF';
DO $$ BEGIN
    ALTER TABLE shipment ADD CONSTRAINT ck_shipment_source CHECK (source IN ('STAFF', 'CUSTOMER', 'LEAD'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- A lead's quoted price and the trip it became.
ALTER TABLE quote_request ADD COLUMN IF NOT EXISTS quoted_amount NUMERIC(14,2) CHECK (quoted_amount >= 0);
ALTER TABLE quote_request ADD COLUMN IF NOT EXISTS shipment_id   BIGINT REFERENCES shipment (shipment_id);

-- The public website still cannot set the staff-only columns, the new ones included.
DROP POLICY IF EXISTS quote_request_public_insert ON quote_request;
CREATE POLICY quote_request_public_insert ON quote_request FOR INSERT TO anon
    WITH CHECK (status = 'NEW' AND source = 'WEBSITE' AND party_id IS NULL AND assigned_to_id IS NULL
                AND quoted_amount IS NULL AND shipment_id IS NULL);

-- ----------------------------------------- 3. company_id and fy_id on insert

/** '2026-27' for a date, with the year starting in the company's fy_start_month (April). */
CREATE OR REPLACE FUNCTION portal_fy_name(d DATE, start_month INT DEFAULT 4) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT y::TEXT || '-' || right((y + 1)::TEXT, 2)
    FROM (SELECT CASE WHEN EXTRACT(MONTH FROM d) >= start_month THEN EXTRACT(YEAR FROM d)::INT
                      ELSE EXTRACT(YEAR FROM d)::INT - 1 END AS y) s
$$;

/** The financial year a date falls in; created (open) the first time a date in it is used. */
CREATE OR REPLACE FUNCTION portal_fy_id(p_company BIGINT, p_date DATE) RETURNS BIGINT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_id    BIGINT;
    v_month INT;
    v_start DATE;
BEGIN
    SELECT fy_id INTO v_id FROM financial_year
    WHERE company_id = p_company AND p_date BETWEEN start_date AND end_date
    ORDER BY start_date DESC LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
    SELECT COALESCE(fy_start_month, 4) INTO v_month FROM company WHERE company_id = p_company;
    v_start := make_date(EXTRACT(YEAR FROM p_date)::INT - CASE WHEN EXTRACT(MONTH FROM p_date) < v_month THEN 1 ELSE 0 END, v_month, 1);
    INSERT INTO financial_year (company_id, fy_name, start_date, end_date)
    VALUES (p_company, portal_fy_name(p_date, v_month), v_start, (v_start + INTERVAL '1 year - 1 day')::DATE)
    ON CONFLICT (company_id, fy_name) DO UPDATE SET fy_name = EXCLUDED.fy_name
    RETURNING fy_id INTO v_id;
    RETURN v_id;
END $$;

/**
 * BEFORE INSERT: fills company_id (the one company) and, when the trigger is
 * given the name of the row's date column, fy_id for that date. Values that
 * are already set are kept.
 */
CREATE OR REPLACE FUNCTION portal_fill_company_fy() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    j JSONB := to_jsonb(NEW);
BEGIN
    IF j ? 'company_id' AND j ->> 'company_id' IS NULL THEN
        j := j || jsonb_build_object('company_id', (SELECT company_id FROM company ORDER BY company_id LIMIT 1));
    END IF;
    IF TG_NARGS > 0 AND j ? 'fy_id' AND j ->> 'fy_id' IS NULL THEN
        j := j || jsonb_build_object('fy_id',
            portal_fy_id((j ->> 'company_id')::BIGINT, COALESCE((j ->> TG_ARGV[0])::DATE, CURRENT_DATE)));
    END IF;
    NEW := jsonb_populate_record(NEW, j);
    RETURN NEW;
END $$;

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('app_user', NULL), ('branch', NULL), ('employee', NULL), ('party', NULL), ('transporter', NULL), ('vehicle', NULL),
        ('driver', NULL), ('account_group', NULL), ('ledger', NULL), ('unit', NULL), ('tax_rate', NULL), ('item', NULL),
        ('shipment', 'shipment_date'), ('sales_order', 'order_date'), ('sales_invoice', 'invoice_date'),
        ('payment', 'voucher_date'), ('expense_voucher', 'voucher_date'), ('journal_voucher', 'voucher_date'),
        ('ledger_entry', 'entry_date')
    ) AS t(tbl, date_col) LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS tr_portal_fill ON %I', r.tbl);
        EXECUTE format('CREATE TRIGGER tr_portal_fill BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION portal_fill_company_fy(%s)',
                       r.tbl, COALESCE(quote_literal(r.date_col), ''));
    END LOOP;
END $$;

-- ------------------------------------------------------- 4. Row level security

-- Tables the portal reads and writes: any active portal user. Which pages a
-- user sees is decided by their role in the portal.
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['company', 'financial_year', 'branch', 'employee', 'party', 'party_address', 'transporter',
                             'vehicle', 'vehicle_document', 'driver', 'shipment', 'shipment_event', 'shipment_document', 'quote_request'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('DROP POLICY IF EXISTS portal_staff ON %I', t);
        EXECUTE format('CREATE POLICY portal_staff ON %I FOR ALL TO authenticated USING (portal_is_staff()) WITH CHECK (portal_is_staff())', t);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO authenticated', t);
    END LOOP;
END $$;

-- 001 let every signed-in Supabase user work the leads; now only portal users can.
DROP POLICY IF EXISTS quote_request_staff_all ON quote_request;

-- Users: every portal user can read the list (names on records); only admins change it.
ALTER TABLE app_user ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_user_read ON app_user;
DROP POLICY IF EXISTS app_user_admin ON app_user;
CREATE POLICY app_user_read ON app_user FOR SELECT TO authenticated USING (portal_is_staff());
CREATE POLICY app_user_admin ON app_user FOR ALL TO authenticated USING (portal_is_admin()) WITH CHECK (portal_is_admin());
REVOKE ALL ON app_user FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_user TO authenticated;

GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;
REVOKE EXECUTE ON FUNCTION portal_user(), portal_is_staff(), portal_is_admin(), portal_fy_id(BIGINT, DATE) FROM anon;
