-- Website "Request a quote" enquiries.
--
-- The existing schema has no table a public visitor can write to safely:
-- shipment, booking and case_record all need a party_id, branch, financial year
-- and so on. This table takes the raw enquiry; staff link it to a party once the
-- lead is qualified.
--
-- Run this once in the Supabase SQL editor (or with `supabase db push`).

CREATE TABLE IF NOT EXISTS quote_request (
    quote_request_id  BIGSERIAL     PRIMARY KEY,
    contact_name      VARCHAR(150)  NOT NULL,
    company_name      VARCHAR(150)  NOT NULL,
    mobile_number     VARCHAR(20)   NOT NULL,
    email             VARCHAR(150),
    pickup_location   VARCHAR(150)  NOT NULL,
    delivery_location VARCHAR(150)  NOT NULL,
    service_type      VARCHAR(30),
    cargo_description VARCHAR(200),
    weight_tonnes     NUMERIC(10,2),
    pickup_date       DATE,
    remarks           TEXT,
    source            VARCHAR(30)   NOT NULL DEFAULT 'WEBSITE',
    status            VARCHAR(12)   NOT NULL DEFAULT 'NEW',
    party_id          BIGINT        REFERENCES party (party_id),
    assigned_to_id    BIGINT        REFERENCES employee (employee_id),
    created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),

    CONSTRAINT ck_quote_status  CHECK (status IN ('NEW', 'CONTACTED', 'QUOTED', 'WON', 'LOST')),
    CONSTRAINT ck_quote_service CHECK (service_type IS NULL OR service_type IN
        ('FULL_TRUCKLOAD', 'PART_LOAD', 'CONTAINER', 'HEAVY_HAUL', 'CONTRACT')),
    CONSTRAINT ck_quote_weight  CHECK (weight_tonnes IS NULL OR (weight_tonnes > 0 AND weight_tonnes <= 1000)),
    CONSTRAINT ck_quote_remarks CHECK (remarks IS NULL OR char_length(remarks) <= 2000)
);

CREATE INDEX IF NOT EXISTS ix_quote_status_date ON quote_request (status, created_at DESC);

-- Row level security: the public website may only add new enquiries.
-- It cannot read, change or delete any row, and cannot set the staff-only columns.
ALTER TABLE quote_request ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS quote_request_public_insert ON quote_request;
CREATE POLICY quote_request_public_insert ON quote_request
    FOR INSERT
    TO anon
    WITH CHECK (
        status = 'NEW'
        AND source = 'WEBSITE'
        AND party_id IS NULL
        AND assigned_to_id IS NULL
    );

-- Signed-in staff can see and work the enquiries.
DROP POLICY IF EXISTS quote_request_staff_all ON quote_request;
CREATE POLICY quote_request_staff_all ON quote_request
    FOR ALL
    TO authenticated
    USING (true)
    WITH CHECK (true);

REVOKE ALL ON quote_request FROM anon;
GRANT INSERT ON quote_request TO anon;
GRANT USAGE ON SEQUENCE quote_request_quote_request_id_seq TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON quote_request TO authenticated;
GRANT USAGE ON SEQUENCE quote_request_quote_request_id_seq TO authenticated;
