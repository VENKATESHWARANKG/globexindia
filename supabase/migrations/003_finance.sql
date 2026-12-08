-- Finance for a transport business, on the business schema's own tables.
--
-- Run once after 002_portal.sql. Safe to run again.
--
--   Orders            sales_order + sales_order_item   (one freight line per order)
--   Invoices          sales_invoice + sales_invoice_item, trips linked in shipment_document
--   Payments received payment (RECEIPT) + payment_allocation
--   Payments made     expense_voucher (expenses) or payment (PAYMENT, to a supplier / fleet company)
--   Ledgers           account_group, ledger, ledger_entry
--   Numbers           document_series, per branch and year: CHN/SI/26-27/0001
--
-- Staff create and cancel documents only through the fin_* functions, so a
-- document, its lines and its ledger_entry rows are written in one
-- transaction and always balance. Staff can read these tables but not write
-- them directly.
--
-- Freight GST (SAC 996791, goods transport agency): RCM (customer pays 5% under
-- reverse charge), FCM5 / FCM12 (forward charge), EXEMPT. Same state as the
-- branch: CGST + SGST, other state: IGST.

-- ------------------------------------------------------- Columns finance adds

ALTER TABLE ledger             ADD COLUMN IF NOT EXISTS system_code VARCHAR(30);   -- used by posting, e.g. FREIGHT_INCOME
CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_system_code ON ledger (company_id, system_code) WHERE system_code IS NOT NULL;

ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS from_city         VARCHAR(100);
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS to_city           VARCHAR(100);
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS vehicle_type      VARCHAR(20);
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS goods_description VARCHAR(200);
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS rate_basis        VARCHAR(10) CHECK (rate_basis IN ('TRIP', 'TONNE', 'KM'));
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS valid_until       DATE;
ALTER TABLE sales_order        ADD COLUMN IF NOT EXISTS payment_terms     VARCHAR(100);

ALTER TABLE sales_invoice      ADD COLUMN IF NOT EXISTS gst_mode    VARCHAR(6) CHECK (gst_mode IN ('RCM', 'FCM5', 'FCM12', 'EXEMPT'));
ALTER TABLE sales_invoice_item ADD COLUMN IF NOT EXISTS description VARCHAR(250);
ALTER TABLE sales_invoice_item ADD COLUMN IF NOT EXISTS shipment_id BIGINT REFERENCES shipment (shipment_id);

ALTER TABLE expense_voucher    ADD COLUMN IF NOT EXISTS status      doc_status_enum NOT NULL DEFAULT 'CONFIRMED';
ALTER TABLE expense_voucher    ADD COLUMN IF NOT EXISTS shipment_id BIGINT REFERENCES shipment (shipment_id);
ALTER TABLE payment            ADD COLUMN IF NOT EXISTS shipment_id BIGINT REFERENCES shipment (shipment_id);
-- Trip-wise income and cost.
ALTER TABLE ledger_entry       ADD COLUMN IF NOT EXISTS shipment_id BIGINT REFERENCES shipment (shipment_id);

-- ------------------------------------------------------------- Setup data

/** Group by name, created if missing. */
CREATE OR REPLACE FUNCTION fin_group(p_company BIGINT, p_name TEXT, p_nature nature_enum) RETURNS BIGINT
LANGUAGE plpgsql AS $$
DECLARE v_id BIGINT;
BEGIN
    SELECT group_id INTO v_id FROM account_group WHERE company_id = p_company AND group_name = p_name;
    IF v_id IS NULL THEN
        INSERT INTO account_group (company_id, group_name, nature, is_system) VALUES (p_company, p_name, p_nature, true)
        RETURNING group_id INTO v_id;
    END IF;
    RETURN v_id;
END $$;

/** Ledgers, items and tax rates the posting needs. An existing ledger with the same name is reused. */
CREATE OR REPLACE FUNCTION fin_setup(p_company BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    r      RECORD;
    v_unit BIGINT;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('FREIGHT_INCOME', 'Freight Income',            'Sales Accounts',           'INCOME',    'SALES'),
        ('OTHER_INCOME',   'Detention & Other Charges', 'Sales Accounts',           'INCOME',    'SALES'),
        ('CGST_OUT',       'CGST Output',               'Duties & Taxes',           'LIABILITY', 'TAX'),
        ('SGST_OUT',       'SGST Output',               'Duties & Taxes',           'LIABILITY', 'TAX'),
        ('IGST_OUT',       'IGST Output',               'Duties & Taxes',           'LIABILITY', 'TAX'),
        ('TDS_RECEIVABLE', 'TDS Receivable',            'Loans & Advances (Asset)', 'ASSET',     'OTHER'),
        ('ROUND_OFF',      'Round Off',                 'Indirect Expenses',        'EXPENSE',   'ROUND_OFF'),
        ('LORRY_HIRE',     'Lorry Hire',                'Direct Expenses',          'EXPENSE',   'EXPENSE'),
        ('DIESEL',         'Diesel',                    'Direct Expenses',          'EXPENSE',   'EXPENSE'),
        ('TOLL',           'Toll & FASTag',             'Direct Expenses',          'EXPENSE',   'EXPENSE'),
        ('DRIVER_BATA',    'Driver Bata',               'Direct Expenses',          'EXPENSE',   'EXPENSE'),
        ('LOADING',        'Loading & Unloading',       'Direct Expenses',          'EXPENSE',   'EXPENSE')
    ) AS t(code, name, grp, nature, ltype) LOOP
        IF NOT EXISTS (SELECT 1 FROM ledger WHERE company_id = p_company AND system_code = r.code) THEN
            UPDATE ledger SET system_code = r.code WHERE company_id = p_company AND ledger_name = r.name AND system_code IS NULL;
            IF NOT FOUND THEN
                INSERT INTO ledger (company_id, group_id, ledger_name, ledger_type, system_code)
                VALUES (p_company, fin_group(p_company, r.grp, r.nature::nature_enum), r.name, r.ltype::ledger_type_enum, r.code);
            END IF;
        END IF;
    END LOOP;

    INSERT INTO unit (company_id, unit_code, unit_name) VALUES (p_company, 'TRIP', 'Trip') ON CONFLICT (company_id, unit_code) DO NOTHING;
    INSERT INTO tax_rate (company_id, tax_name, tax_percent) VALUES (p_company, 'GST 5%', 5), (p_company, 'GST 12%', 12)
    ON CONFLICT (company_id, tax_name) DO NOTHING;
    SELECT unit_id INTO v_unit FROM unit WHERE company_id = p_company AND unit_code = 'TRIP';
    INSERT INTO item (company_id, item_code, item_name, item_type, hsn_sac_code, unit_id)
    VALUES (p_company, 'FREIGHT',   'Freight charges',       'SERVICE', '996791', v_unit),
           (p_company, 'DETENTION', 'Detention charges',     'SERVICE', '996791', v_unit),
           (p_company, 'LOADING',   'Loading / unloading',   'SERVICE', '996791', v_unit),
           (p_company, 'OTHER',     'Other freight charges', 'SERVICE', '996791', v_unit)
    ON CONFLICT (company_id, item_code) DO NOTHING;
END $$;

SELECT fin_setup(company_id) FROM company;

-- ---------------------------------------------------------------- Helpers

CREATE OR REPLACE FUNCTION fin_require_staff() RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF NOT portal_is_staff() THEN RAISE EXCEPTION 'Only portal staff can do this.' USING ERRCODE = '42501'; END IF;
END $$;

CREATE OR REPLACE FUNCTION fin_ledger(p_company BIGINT, p_code TEXT) RETURNS BIGINT LANGUAGE plpgsql STABLE AS $$
DECLARE v_id BIGINT;
BEGIN
    SELECT ledger_id INTO v_id FROM ledger WHERE company_id = p_company AND system_code = p_code;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Ledger % is missing. Run SELECT fin_setup(%).', p_code, p_company; END IF;
    RETURN v_id;
END $$;

/** Next number from document_series, e.g. CHN/SI/26-27/0001. The series row is locked, so numbers never repeat. */
CREATE OR REPLACE FUNCTION fin_next_no(p_branch BIGINT, p_doc_type TEXT, p_date DATE) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
    v_company BIGINT;
    v_code    TEXT;
    v_fy      BIGINT;
    v_abbr    TEXT := CASE p_doc_type WHEN 'RCPT' THEN 'RC' WHEN 'PAY' THEN 'PY' WHEN 'EXP' THEN 'EX' WHEN 'CONTRA' THEN 'CT' ELSE p_doc_type END;
    s         document_series%ROWTYPE;
BEGIN
    SELECT company_id, branch_code INTO v_company, v_code FROM branch WHERE branch_id = p_branch;
    IF v_code IS NULL THEN RAISE EXCEPTION 'Branch % not found', p_branch; END IF;
    v_fy := portal_fy_id(v_company, p_date);
    INSERT INTO document_series (branch_id, fy_id, doc_type, prefix, next_number, pad_length)
    VALUES (p_branch, v_fy, p_doc_type,
            v_code || '/' || v_abbr || '/' || (SELECT to_char(start_date, 'YY') || '-' || to_char(end_date, 'YY') FROM financial_year WHERE fy_id = v_fy) || '/', 1, 4)
    ON CONFLICT (branch_id, fy_id, doc_type) DO NOTHING;
    UPDATE document_series SET next_number = next_number + 1
    WHERE branch_id = p_branch AND fy_id = v_fy AND doc_type = p_doc_type
    RETURNING * INTO s;
    RETURN s.prefix || lpad((s.next_number - 1)::TEXT, s.pad_length, '0');
END $$;

/** The party's own ledger under Sundry Debtors / Creditors, created and linked on first use. */
CREATE OR REPLACE FUNCTION fin_party_ledger(p_party BIGINT) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    p    party%ROWTYPE;
    v_id BIGINT;
BEGIN
    SELECT * INTO p FROM party WHERE party_id = p_party FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer % not found', p_party; END IF;
    IF p.ledger_id IS NOT NULL THEN RETURN p.ledger_id; END IF;
    SELECT ledger_id INTO v_id FROM ledger WHERE company_id = p.company_id AND ledger_name = p.party_name;
    IF v_id IS NULL THEN
        INSERT INTO ledger (company_id, group_id, ledger_name, ledger_type)
        VALUES (p.company_id,
                fin_group(p.company_id, CASE WHEN p.party_type = 'SUPPLIER' THEN 'Sundry Creditors' ELSE 'Sundry Debtors' END,
                          CASE WHEN p.party_type = 'SUPPLIER' THEN 'LIABILITY' ELSE 'ASSET' END::nature_enum),
                p.party_name || ' (' || p.party_code || ')',
                CASE WHEN p.party_type = 'SUPPLIER' THEN 'SUPPLIER' ELSE 'CUSTOMER' END::ledger_type_enum)
        RETURNING ledger_id INTO v_id;
    END IF;
    UPDATE party SET ledger_id = v_id WHERE party_id = p_party;
    RETURN v_id;
END $$;

/**
 * Writes the ledger_entry rows of one voucher. p_lines: [{ledger_id, debit, credit, party_id?, shipment_id?}].
 * Zero lines are skipped. The rows must balance (checked at commit).
 */
CREATE OR REPLACE FUNCTION fin_post(p_type voucher_type_enum, p_id BIGINT, p_no TEXT, p_date DATE, p_branch BIGINT, p_narration TEXT, p_lines JSONB)
RETURNS VOID LANGUAGE sql AS $$
    INSERT INTO ledger_entry (company_id, branch_id, entry_date, ledger_id, party_id, debit, credit, voucher_type, voucher_id, voucher_no, narration, shipment_id)
    SELECT (SELECT company_id FROM branch WHERE branch_id = p_branch), p_branch, p_date, (l ->> 'ledger_id')::BIGINT, NULLIF(l ->> 'party_id', '')::BIGINT,
           round(COALESCE((l ->> 'debit')::NUMERIC, 0), 2), round(COALESCE((l ->> 'credit')::NUMERIC, 0), 2),
           p_type, p_id, p_no, left(p_narration, 300), NULLIF(l ->> 'shipment_id', '')::BIGINT
    FROM jsonb_array_elements(p_lines) l
    WHERE round(COALESCE((l ->> 'debit')::NUMERIC, 0), 2) > 0 OR round(COALESCE((l ->> 'credit')::NUMERIC, 0), 2) > 0
$$;

/** Every voucher's ledger_entry rows must balance. Checked at the end of the transaction. */
CREATE OR REPLACE FUNCTION fin_check_balanced() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    v_type voucher_type_enum := COALESCE(NEW.voucher_type, OLD.voucher_type);
    v_id   BIGINT := COALESCE(NEW.voucher_id, OLD.voucher_id);
    v_diff NUMERIC;
BEGIN
    SELECT COALESCE(SUM(debit - credit), 0) INTO v_diff FROM ledger_entry WHERE voucher_type = v_type AND voucher_id = v_id;
    IF v_diff <> 0 THEN RAISE EXCEPTION '% % does not balance (difference %)', v_type, v_id, v_diff; END IF;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS tr_ledger_entry_balanced ON ledger_entry;
CREATE CONSTRAINT TRIGGER tr_ledger_entry_balanced AFTER INSERT OR UPDATE OR DELETE ON ledger_entry
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fin_check_balanced();

/** Who is doing it, for created_by. */
CREATE OR REPLACE FUNCTION fin_who() RETURNS TEXT LANGUAGE sql STABLE AS $$ SELECT left(auth.jwt() ->> 'email', 100) $$;

/** Billing state of a customer: default billing address, else the branch's state. */
CREATE OR REPLACE FUNCTION fin_party_state(p_party BIGINT, p_branch BIGINT) RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        (SELECT state_code FROM party_address WHERE party_id = p_party AND address_type = 'BILLING' AND state_code IS NOT NULL
         ORDER BY is_default DESC, address_id LIMIT 1),
        (SELECT state_code FROM branch WHERE branch_id = p_branch), '33')
$$;

-- ==================================================================== Orders

/**
 * Creates (p_id null) or changes a freight order.
 * p: {branch_id, party_id, order_date, customer_ref, from_city, to_city, vehicle_type, goods_description,
 *     rate_basis, rate, quantity, valid_until, payment_terms, status, remarks}
 * status: CONFIRMED (open), PARTIAL (being billed), COMPLETED, CANCELLED.
 */
CREATE OR REPLACE FUNCTION fin_save_order(p JSONB, p_id BIGINT DEFAULT NULL) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    v_id     BIGINT := p_id;
    v_branch BIGINT;
    v_date   DATE   := (p ->> 'order_date')::DATE;
    v_total  NUMERIC := round((p ->> 'rate')::NUMERIC * (p ->> 'quantity')::NUMERIC, 2);
    v_co     BIGINT;
BEGIN
    PERFORM fin_require_staff();
    IF (p ->> 'quantity')::NUMERIC <= 0 OR (p ->> 'rate')::NUMERIC < 0 THEN RAISE EXCEPTION 'Enter a rate and a quantity above zero.'; END IF;
    IF v_id IS NULL THEN
        v_branch := (p ->> 'branch_id')::BIGINT;
        INSERT INTO sales_order (branch_id, order_no, order_date, customer_id, invoice_type, order_channel, customer_ref_no,
                                 from_city, to_city, vehicle_type, goods_description, rate_basis, valid_until, payment_terms,
                                 sub_total, grand_total, status, remarks, created_by)
        VALUES (v_branch, fin_next_no(v_branch, 'SO', v_date), v_date, (p ->> 'party_id')::BIGINT, 'WHOLESALE', 'PHONE', p ->> 'customer_ref',
                p ->> 'from_city', p ->> 'to_city', p ->> 'vehicle_type', p ->> 'goods_description', COALESCE(p ->> 'rate_basis', 'TRIP'),
                NULLIF(p ->> 'valid_until', '')::DATE, p ->> 'payment_terms', v_total, v_total,
                COALESCE(p ->> 'status', 'CONFIRMED')::doc_status_enum, p ->> 'remarks', fin_who())
        RETURNING sales_order_id INTO v_id;
        SELECT company_id INTO v_co FROM branch WHERE branch_id = v_branch;
        INSERT INTO sales_order_item (sales_order_id, line_no, item_id, qty, unit_id, rate, line_total)
        SELECT v_id, 1, item_id, (p ->> 'quantity')::NUMERIC, unit_id, (p ->> 'rate')::NUMERIC, v_total
        FROM item WHERE company_id = v_co AND item_code = 'FREIGHT';
    ELSE
        UPDATE sales_order SET order_date = v_date, customer_id = (p ->> 'party_id')::BIGINT, customer_ref_no = p ->> 'customer_ref',
            from_city = p ->> 'from_city', to_city = p ->> 'to_city', vehicle_type = p ->> 'vehicle_type', goods_description = p ->> 'goods_description',
            rate_basis = COALESCE(p ->> 'rate_basis', 'TRIP'), valid_until = NULLIF(p ->> 'valid_until', '')::DATE, payment_terms = p ->> 'payment_terms',
            sub_total = v_total, grand_total = v_total, status = COALESCE(p ->> 'status', 'CONFIRMED')::doc_status_enum, remarks = p ->> 'remarks'
        WHERE sales_order_id = v_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'That order no longer exists.'; END IF;
        UPDATE sales_order_item SET qty = (p ->> 'quantity')::NUMERIC, rate = (p ->> 'rate')::NUMERIC, line_total = v_total
        WHERE sales_order_id = v_id AND line_no = 1;
    END IF;
    RETURN v_id;
END $$;

/** Open, part billed or fully billed, from the invoices raised against the order. */
CREATE OR REPLACE FUNCTION fin_order_status(p_order BIGINT) RETURNS VOID LANGUAGE sql AS $$
    UPDATE sales_order o SET status = CASE
        WHEN b.billed <= 0 THEN 'CONFIRMED' WHEN b.billed >= o.sub_total THEN 'COMPLETED' ELSE 'PARTIAL' END::doc_status_enum
    FROM (SELECT COALESCE(SUM(taxable_amount), 0) AS billed FROM sales_invoice WHERE sales_order_id = p_order AND status <> 'CANCELLED') b
    WHERE o.sales_order_id = p_order AND o.status <> 'CANCELLED'
$$;

-- ================================================================== Invoices

/**
 * Creates and posts a freight invoice.
 * p: {branch_id, party_id, invoice_date, gst_mode, place_of_supply?, sales_order_id?, remarks?,
 *     lines: [{shipment_id?, line_type: FREIGHT|DETENTION|LOADING|OTHER, description, quantity, rate}]}
 * Tax is worked out per line and added up, so lines and header always agree.
 */
CREATE OR REPLACE FUNCTION fin_create_invoice(p JSONB) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    v_branch  BIGINT := (p ->> 'branch_id')::BIGINT;
    v_party   BIGINT := (p ->> 'party_id')::BIGINT;
    v_date    DATE   := COALESCE((p ->> 'invoice_date')::DATE, CURRENT_DATE);
    v_mode    TEXT   := COALESCE(p ->> 'gst_mode', 'RCM');
    v_rate    NUMERIC := CASE v_mode WHEN 'FCM5' THEN 5 WHEN 'FCM12' THEN 12 ELSE 0 END;
    v_co      BIGINT;
    v_home    TEXT;
    v_pos     TEXT;
    v_inter   BOOLEAN;
    v_days    INT;
    v_no      TEXT;
    v_id      BIGINT;
    v_n       INT := 0;
    l         JSONB;
    v_amt     NUMERIC;
    v_c       NUMERIC;
    v_i       NUMERIC;
    v_taxable NUMERIC := 0;
    v_cgst    NUMERIC := 0;
    v_igst    NUMERIC := 0;
    v_gross   NUMERIC;
    v_total   NUMERIC;
    v_ship    BIGINT;
    v_lines   JSONB := '[]';
    v_order   BIGINT := NULLIF(p ->> 'sales_order_id', '')::BIGINT;
BEGIN
    PERFORM fin_require_staff();
    IF jsonb_array_length(COALESCE(p -> 'lines', '[]')) = 0 THEN RAISE EXCEPTION 'Add at least one line.'; END IF;
    SELECT company_id, COALESCE(state_code, '33') INTO v_co, v_home FROM branch WHERE branch_id = v_branch;
    SELECT COALESCE(credit_days, 0) INTO v_days FROM party WHERE party_id = v_party;
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose a customer.'; END IF;
    v_pos   := COALESCE(NULLIF(p ->> 'place_of_supply', ''), fin_party_state(v_party, v_branch));
    v_inter := v_pos <> v_home;
    v_no    := fin_next_no(v_branch, 'SI', v_date);

    INSERT INTO sales_invoice (branch_id, invoice_no, invoice_date, invoice_type, customer_id, sales_order_id, billing_address_id,
                               place_of_supply, is_interstate, due_date, gst_mode, remarks, created_by)
    VALUES (v_branch, v_no, v_date, 'WHOLESALE', v_party, v_order,
            (SELECT address_id FROM party_address WHERE party_id = v_party AND address_type = 'BILLING' ORDER BY is_default DESC, address_id LIMIT 1),
            v_pos, v_inter, v_date + v_days, v_mode, p ->> 'remarks', fin_who())
    RETURNING sales_invoice_id INTO v_id;

    FOR l IN SELECT * FROM jsonb_array_elements(p -> 'lines') LOOP
        v_n    := v_n + 1;
        v_amt  := round((l ->> 'quantity')::NUMERIC * (l ->> 'rate')::NUMERIC, 2);
        v_c    := CASE WHEN v_inter THEN 0 ELSE round(v_amt * v_rate / 200, 2) END;
        v_i    := CASE WHEN v_inter THEN round(v_amt * v_rate / 100, 2) ELSE 0 END;
        v_ship := NULLIF(l ->> 'shipment_id', '')::BIGINT;
        IF (l ->> 'quantity')::NUMERIC <= 0 OR (l ->> 'rate')::NUMERIC < 0 THEN RAISE EXCEPTION 'Line % needs a quantity above zero and a rate.', v_n; END IF;
        IF v_ship IS NOT NULL AND COALESCE(l ->> 'line_type', 'FREIGHT') = 'FREIGHT' THEN
            PERFORM 1 FROM shipment WHERE shipment_id = v_ship FOR UPDATE;   -- two people cannot bill the same trip at once
            IF EXISTS (SELECT 1 FROM sales_invoice_item ii JOIN sales_invoice si USING (sales_invoice_id) JOIN item it USING (item_id)
                       WHERE ii.shipment_id = v_ship AND it.item_code = 'FREIGHT' AND si.status <> 'CANCELLED' AND si.sales_invoice_id <> v_id) THEN
                RAISE EXCEPTION 'Trip % has already been invoiced.', (SELECT shipment_no FROM shipment WHERE shipment_id = v_ship);
            END IF;
            INSERT INTO shipment_document (shipment_id, sales_invoice_id) VALUES (v_ship, v_id);
        END IF;
        INSERT INTO sales_invoice_item (sales_invoice_id, line_no, item_id, qty, unit_id, rate, gross_amount, taxable_amount, tax_percent,
                                        cgst_amount, sgst_amount, igst_amount, line_total, description, shipment_id)
        SELECT v_id, v_n, item_id, (l ->> 'quantity')::NUMERIC, unit_id, (l ->> 'rate')::NUMERIC, v_amt, v_amt, v_rate,
               v_c, v_c, v_i, v_amt + 2 * v_c + v_i, left(l ->> 'description', 250), v_ship
        FROM item WHERE company_id = v_co AND item_code = COALESCE(l ->> 'line_type', 'FREIGHT');
        IF NOT FOUND THEN RAISE EXCEPTION 'Unknown line type %', l ->> 'line_type'; END IF;
        v_taxable := v_taxable + v_amt;
        v_cgst    := v_cgst + v_c;
        v_igst    := v_igst + v_i;
        v_lines   := v_lines || jsonb_build_object('ledger_id',
                        fin_ledger(v_co, CASE WHEN COALESCE(l ->> 'line_type', 'FREIGHT') = 'FREIGHT' THEN 'FREIGHT_INCOME' ELSE 'OTHER_INCOME' END),
                        'credit', v_amt, 'shipment_id', v_ship);
    END LOOP;
    IF v_taxable <= 0 THEN RAISE EXCEPTION 'The invoice total must be more than zero.'; END IF;

    v_gross := v_taxable + 2 * v_cgst + v_igst;
    v_total := round(v_gross);
    UPDATE sales_invoice SET gross_amount = v_taxable, taxable_amount = v_taxable, cgst_amount = v_cgst, sgst_amount = v_cgst,
        igst_amount = v_igst, round_off = v_total - v_gross, grand_total = v_total
    WHERE sales_invoice_id = v_id;

    -- Dr customer; Cr freight / other income per line; Cr output GST; round off either side.
    PERFORM fin_post('SALES_INVOICE', v_id, v_no, v_date, v_branch, 'Invoice ' || v_no,
        jsonb_build_array(jsonb_build_object('ledger_id', fin_party_ledger(v_party), 'party_id', v_party, 'debit', v_total))
        || v_lines
        || jsonb_build_array(
            jsonb_build_object('ledger_id', fin_ledger(v_co, 'CGST_OUT'), 'credit', v_cgst),
            jsonb_build_object('ledger_id', fin_ledger(v_co, 'SGST_OUT'), 'credit', v_cgst),
            jsonb_build_object('ledger_id', fin_ledger(v_co, 'IGST_OUT'), 'credit', v_igst),
            jsonb_build_object('ledger_id', fin_ledger(v_co, 'ROUND_OFF'),
                'debit', GREATEST(v_gross - v_total, 0), 'credit', GREATEST(v_total - v_gross, 0))));

    PERFORM fin_order_status(v_order);
    RETURN v_id;
END $$;

-- ========================================================= Payments received

/**
 * Creates and posts money received from a customer.
 * p: {branch_id, party_id, receipt_date, mode, deposit_ledger_id, amount, tds_amount?, reference_no?, reference_date?, remarks?,
 *     allocations: [{invoice_id, amount}]}
 * amount is the money that came in; TDS deducted by the customer settles the invoice too. Anything not set off is an advance.
 */
CREATE OR REPLACE FUNCTION fin_create_receipt(p JSONB) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    v_branch BIGINT  := (p ->> 'branch_id')::BIGINT;
    v_party  BIGINT  := (p ->> 'party_id')::BIGINT;
    v_date   DATE    := COALESCE((p ->> 'receipt_date')::DATE, CURRENT_DATE);
    v_amount NUMERIC := round((p ->> 'amount')::NUMERIC, 2);
    v_tds    NUMERIC := round(COALESCE((p ->> 'tds_amount')::NUMERIC, 0), 2);
    v_mode   payment_mode_enum := (p ->> 'mode')::payment_mode_enum;
    v_co     BIGINT;
    v_alloc  NUMERIC := 0;
    v_no     TEXT;
    v_id     BIGINT;
    v_ledger BIGINT;
    a        RECORD;
    inv      sales_invoice%ROWTYPE;
BEGIN
    PERFORM fin_require_staff();
    IF v_amount <= 0 THEN RAISE EXCEPTION 'Enter the amount received.'; END IF;
    SELECT company_id INTO v_co FROM branch WHERE branch_id = v_branch;
    v_ledger := fin_party_ledger(v_party);
    v_no := fin_next_no(v_branch, 'RCPT', v_date);
    INSERT INTO payment (branch_id, voucher_no, voucher_date, payment_type, party_id, from_ledger_id, to_ledger_id, payment_mode,
                         amount, tds_amount, cheque_no, cheque_date, reference_no, narration, created_by)
    VALUES (v_branch, v_no, v_date, 'RECEIPT', v_party, v_ledger, (p ->> 'deposit_ledger_id')::BIGINT, v_mode, v_amount, v_tds,
            CASE WHEN v_mode = 'CHEQUE' THEN left(p ->> 'reference_no', 30) END,
            CASE WHEN v_mode = 'CHEQUE' THEN NULLIF(p ->> 'reference_date', '')::DATE END,
            CASE WHEN v_mode <> 'CHEQUE' THEN p ->> 'reference_no' END, p ->> 'remarks', fin_who())
    RETURNING payment_id INTO v_id;

    FOR a IN SELECT (x ->> 'invoice_id')::BIGINT AS invoice_id, round((x ->> 'amount')::NUMERIC, 2) AS amount
             FROM jsonb_array_elements(COALESCE(p -> 'allocations', '[]')) x WHERE (x ->> 'amount')::NUMERIC > 0 LOOP
        SELECT * INTO inv FROM sales_invoice WHERE sales_invoice_id = a.invoice_id FOR UPDATE;
        IF NOT FOUND OR inv.customer_id <> v_party OR inv.status = 'CANCELLED'
           OR inv.grand_total - inv.received_amount - inv.returned_amount < a.amount THEN
            RAISE EXCEPTION 'Invoice % is not open for this customer, or the amount is more than is due.', COALESCE(inv.invoice_no, a.invoice_id::TEXT);
        END IF;
        INSERT INTO payment_allocation (payment_id, sales_invoice_id, invoice_balance_before, allocated_amount, is_part_payment)
        VALUES (v_id, a.invoice_id, inv.grand_total - inv.received_amount - inv.returned_amount, a.amount,
                a.amount < inv.grand_total - inv.received_amount - inv.returned_amount);
        UPDATE sales_invoice SET received_amount = received_amount + a.amount,
            payment_status = CASE WHEN received_amount + a.amount + returned_amount >= grand_total THEN 'PAID' ELSE 'PARTIAL' END::pay_status_enum
        WHERE sales_invoice_id = a.invoice_id;
        v_alloc := v_alloc + a.amount;
    END LOOP;
    IF v_alloc > v_amount + v_tds THEN RAISE EXCEPTION 'You have allocated more than was received.'; END IF;
    UPDATE payment SET allocated_amount = v_alloc, unallocated_amount = v_amount + v_tds - v_alloc WHERE payment_id = v_id;

    -- Dr cash/bank, Dr TDS receivable; Cr customer.
    PERFORM fin_post('RECEIPT', v_id, v_no, v_date, v_branch,
        'Received from ' || (SELECT party_name FROM party WHERE party_id = v_party) || COALESCE(' · ' || (p ->> 'reference_no'), ''),
        jsonb_build_array(
            jsonb_build_object('ledger_id', (p ->> 'deposit_ledger_id')::BIGINT, 'debit', v_amount),
            jsonb_build_object('ledger_id', fin_ledger(v_co, 'TDS_RECEIVABLE'), 'debit', v_tds),
            jsonb_build_object('ledger_id', v_ledger, 'party_id', v_party, 'credit', v_amount + v_tds)));
    RETURN v_id;
END $$;

-- ============================================================= Payments made

/**
 * Money paid out from cash or bank.
 * p: {branch_id, payment_date, paid_from_ledger_id, paid_to_ledger_id, mode, amount, shipment_id?, reference_no?, remarks?}
 * To an expense ledger (diesel, toll, rent ...): an expense_voucher. To anyone else (a fleet company, a supplier,
 * a loan): a payment of type PAYMENT. Returns {"table": ..., "id": ...}.
 */
CREATE OR REPLACE FUNCTION fin_create_payment(p JSONB) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE
    v_branch BIGINT  := (p ->> 'branch_id')::BIGINT;
    v_date   DATE    := COALESCE((p ->> 'payment_date')::DATE, CURRENT_DATE);
    v_amount NUMERIC := round((p ->> 'amount')::NUMERIC, 2);
    v_from   BIGINT  := (p ->> 'paid_from_ledger_id')::BIGINT;
    v_to     BIGINT  := (p ->> 'paid_to_ledger_id')::BIGINT;
    v_ship   BIGINT  := NULLIF(p ->> 'shipment_id', '')::BIGINT;
    v_party  BIGINT;
    v_nature nature_enum;
    v_no     TEXT;
    v_id     BIGINT;
BEGIN
    PERFORM fin_require_staff();
    IF v_amount <= 0 THEN RAISE EXCEPTION 'Enter the amount paid.'; END IF;
    IF v_from = v_to THEN RAISE EXCEPTION 'Paid from and paid to must be different ledgers.'; END IF;
    SELECT g.nature INTO v_nature FROM ledger l JOIN account_group g USING (group_id) WHERE l.ledger_id = v_to;
    IF v_nature = 'EXPENSE' THEN
        v_no := fin_next_no(v_branch, 'EXP', v_date);
        INSERT INTO expense_voucher (branch_id, voucher_no, voucher_date, paid_from_ledger_id, total_amount, paid_to, narration, shipment_id, created_by)
        VALUES (v_branch, v_no, v_date, v_from, v_amount, left(p ->> 'reference_no', 150), p ->> 'remarks', v_ship, fin_who())
        RETURNING expense_voucher_id INTO v_id;
        INSERT INTO expense_voucher_line (expense_voucher_id, expense_ledger_id, amount, bill_no, description)
        VALUES (v_id, v_to, v_amount, left(p ->> 'reference_no', 40), left(p ->> 'remarks', 250));
        PERFORM fin_post('EXPENSE', v_id, v_no, v_date, v_branch, COALESCE(p ->> 'remarks', 'Expense'), jsonb_build_array(
            jsonb_build_object('ledger_id', v_to, 'debit', v_amount, 'shipment_id', v_ship),
            jsonb_build_object('ledger_id', v_from, 'credit', v_amount)));
        RETURN jsonb_build_object('table', 'expense_voucher', 'id', v_id);
    END IF;
    SELECT party_id INTO v_party FROM party WHERE ledger_id = v_to LIMIT 1;
    v_no := fin_next_no(v_branch, 'PAY', v_date);
    INSERT INTO payment (branch_id, voucher_no, voucher_date, payment_type, party_id, from_ledger_id, to_ledger_id, payment_mode,
                         amount, unallocated_amount, reference_no, narration, shipment_id, created_by)
    VALUES (v_branch, v_no, v_date, 'PAYMENT', v_party, v_from, v_to, (p ->> 'mode')::payment_mode_enum,
            v_amount, v_amount, p ->> 'reference_no', p ->> 'remarks', v_ship, fin_who())
    RETURNING payment_id INTO v_id;
    PERFORM fin_post('PAYMENT', v_id, v_no, v_date, v_branch, COALESCE(p ->> 'remarks', 'Payment'), jsonb_build_array(
        jsonb_build_object('ledger_id', v_to, 'party_id', v_party, 'debit', v_amount, 'shipment_id', v_ship),
        jsonb_build_object('ledger_id', v_from, 'credit', v_amount)));
    RETURN jsonb_build_object('table', 'payment', 'id', v_id);
END $$;

-- ================================================================== Ledgers

/**
 * Adds or changes a ledger. ledger_type follows from its group.
 * p: {ledger_name, group_id, branch_id?, opening_balance, opening_side: DR|CR, bank_account_no?, bank_ifsc?, is_active}
 */
CREATE OR REPLACE FUNCTION fin_save_ledger(p JSONB, p_id BIGINT DEFAULT NULL) RETURNS BIGINT LANGUAGE plpgsql AS $$
DECLARE
    v_id    BIGINT := p_id;
    v_group account_group%ROWTYPE;
    v_type  ledger_type_enum;
BEGIN
    PERFORM fin_require_staff();
    IF p ? 'group_id' THEN
        SELECT * INTO v_group FROM account_group WHERE group_id = (p ->> 'group_id')::BIGINT;
        v_type := CASE
            WHEN v_group.group_name = 'Cash-in-Hand' THEN 'CASH'
            WHEN v_group.group_name = 'Bank Accounts' THEN 'BANK'
            WHEN v_group.group_name = 'Sundry Debtors' THEN 'CUSTOMER'
            WHEN v_group.group_name = 'Sundry Creditors' THEN 'SUPPLIER'
            WHEN v_group.group_name = 'Duties & Taxes' THEN 'TAX'
            WHEN v_group.nature = 'EXPENSE' THEN 'EXPENSE'
            WHEN v_group.nature = 'INCOME' THEN 'INCOME'
            WHEN v_group.nature = 'CAPITAL' THEN 'CAPITAL'
            ELSE 'OTHER' END;
    END IF;
    IF v_id IS NULL THEN
        INSERT INTO ledger (group_id, ledger_name, ledger_type, branch_id, account_number, ifsc_code, opening_balance, opening_dr_cr, is_active)
        VALUES (v_group.group_id, p ->> 'ledger_name', v_type, NULLIF(p ->> 'branch_id', '')::BIGINT, p ->> 'bank_account_no', p ->> 'bank_ifsc',
                COALESCE((p ->> 'opening_balance')::NUMERIC, 0), CASE WHEN p ->> 'opening_side' = 'CR' THEN 'C' ELSE 'D' END,
                COALESCE((p ->> 'is_active')::BOOLEAN, true))
        RETURNING ledger_id INTO v_id;
    ELSE
        UPDATE ledger SET ledger_name = p ->> 'ledger_name',
            -- The type follows the group only when the group changes, so CASH, ROUND_OFF ... stay as they are.
            ledger_type = CASE WHEN v_group.group_id IS DISTINCT FROM group_id THEN COALESCE(v_type, ledger_type) ELSE ledger_type END,
            group_id = COALESCE(v_group.group_id, group_id),
            branch_id = NULLIF(p ->> 'branch_id', '')::BIGINT, account_number = p ->> 'bank_account_no', ifsc_code = p ->> 'bank_ifsc',
            opening_balance = COALESCE((p ->> 'opening_balance')::NUMERIC, 0), opening_dr_cr = CASE WHEN p ->> 'opening_side' = 'CR' THEN 'C' ELSE 'D' END,
            is_active = COALESCE((p ->> 'is_active')::BOOLEAN, true)
        WHERE ledger_id = v_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'That ledger no longer exists.'; END IF;
    END IF;
    RETURN v_id;
END $$;

-- =================================================================== Cancel

/**
 * Cancels an invoice, a receipt, a payment or an expense: marks it cancelled and removes its
 * ledger_entry rows. The number is not reused. An invoice with money received against it cannot be cancelled.
 */
CREATE OR REPLACE FUNCTION fin_cancel(p_table TEXT, p_id BIGINT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
    a RECORD;
BEGIN
    PERFORM fin_require_staff();
    IF p_table = 'sales_invoice' THEN
        IF (SELECT received_amount FROM sales_invoice WHERE sales_invoice_id = p_id) > 0 THEN
            RAISE EXCEPTION 'Payments have been received against this invoice. Cancel those receipts first.';
        END IF;
        UPDATE sales_invoice SET status = 'CANCELLED' WHERE sales_invoice_id = p_id AND status <> 'CANCELLED';
        IF NOT FOUND THEN RAISE EXCEPTION 'That invoice is already cancelled.'; END IF;
        DELETE FROM shipment_document WHERE sales_invoice_id = p_id;   -- the trips can be billed again
        DELETE FROM ledger_entry WHERE voucher_type = 'SALES_INVOICE' AND voucher_id = p_id;
        PERFORM fin_order_status((SELECT sales_order_id FROM sales_invoice WHERE sales_invoice_id = p_id));
    ELSIF p_table = 'payment' THEN
        UPDATE payment SET status = 'CANCELLED' WHERE payment_id = p_id AND status <> 'CANCELLED';
        IF NOT FOUND THEN RAISE EXCEPTION 'That payment is already cancelled.'; END IF;
        FOR a IN SELECT sales_invoice_id, allocated_amount FROM payment_allocation WHERE payment_id = p_id AND sales_invoice_id IS NOT NULL LOOP
            UPDATE sales_invoice SET received_amount = received_amount - a.allocated_amount,
                payment_status = CASE WHEN received_amount - a.allocated_amount <= 0 THEN 'UNPAID' ELSE 'PARTIAL' END::pay_status_enum
            WHERE sales_invoice_id = a.sales_invoice_id;
        END LOOP;
        DELETE FROM ledger_entry WHERE voucher_type IN ('RECEIPT', 'PAYMENT', 'CONTRA') AND voucher_id = p_id;
    ELSIF p_table = 'expense_voucher' THEN
        UPDATE expense_voucher SET status = 'CANCELLED' WHERE expense_voucher_id = p_id AND status <> 'CANCELLED';
        IF NOT FOUND THEN RAISE EXCEPTION 'That expense is already cancelled.'; END IF;
        DELETE FROM ledger_entry WHERE voucher_type = 'EXPENSE' AND voucher_id = p_id;
    ELSE
        RAISE EXCEPTION 'Cannot cancel %', p_table;
    END IF;
END $$;

-- ================================================================= Security

-- Signed-in portal staff can read finance; writes go through the functions above.
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['document_series', 'account_group', 'ledger', 'ledger_entry', 'unit', 'tax_rate', 'item',
                             'sales_order', 'sales_order_item', 'sales_invoice', 'sales_invoice_item', 'payment', 'payment_allocation',
                             'expense_voucher', 'expense_voucher_line', 'journal_voucher', 'journal_line'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('DROP POLICY IF EXISTS portal_staff_read ON %I', t);
        EXECUTE format('CREATE POLICY portal_staff_read ON %I FOR SELECT TO authenticated USING (portal_is_staff())', t);
        EXECUTE format('REVOKE ALL ON %I FROM anon', t);
        EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM authenticated', t);
        EXECUTE format('GRANT SELECT ON %I TO authenticated', t);
    END LOOP;
END $$;

-- The functions run as their owner (to write the tables above) and check portal_is_staff() first.
DO $$
DECLARE
    f TEXT;
BEGIN
    FOREACH f IN ARRAY ARRAY['fin_save_order(jsonb, bigint)', 'fin_create_invoice(jsonb)', 'fin_create_receipt(jsonb)',
                             'fin_create_payment(jsonb)', 'fin_save_ledger(jsonb, bigint)', 'fin_cancel(text, bigint)'] LOOP
        EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER SET search_path = public', f);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
    END LOOP;
    -- Internal helpers are not called from the browser.
    FOREACH f IN ARRAY ARRAY['fin_setup(bigint)', 'fin_group(bigint, text, nature_enum)', 'fin_next_no(bigint, text, date)',
                             'fin_party_ledger(bigint)', 'fin_order_status(bigint)', 'fin_post(voucher_type_enum, bigint, text, date, bigint, text, jsonb)'] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    END LOOP;
END $$;
