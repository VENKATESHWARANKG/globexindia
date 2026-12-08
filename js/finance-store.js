// Finance data for the company portal: orders, invoices, payments received,
// payments made and the ledger.
//
// Two backends with the same API:
//   * Supabase, when js/supabase-config.js has a project URL and anon key. The
//     data lives in the business schema's own tables (sales_order, sales_invoice,
//     payment, payment_allocation, expense_voucher, ledger, ledger_entry ...).
//     Documents are written by the fin_* functions in
//     supabase/migrations/003_finance.sql, which post the ledger in one transaction.
//   * This browser (localStorage), otherwise. The same posting rules are
//     applied here so the pages can be used before the database is connected.
//
// Every page reads one snapshot() and calls a create/cancel function to write.
// Both backends return the same shapes, so the pages do not care which is used.
import { db as portalDb, dayOffset, ONLINE } from "./company-store.js";
import { client, run, allRows } from "./supabase-client.js";

export const MODE = ONLINE ? "supabase" : "local";

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fail = (message) => {
  throw new Error(message);
};

/** '2026-27' for a YYYY-MM-DD date. The financial year starts in April. */
export function fyOf(date) {
  const [y, m] = date.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}
/** First day of the financial year a date falls in. */
export const fyStart = (date) => `${fyOf(date).slice(0, 4)}-04-01`;

export const GST_MODES = {
  RCM: { label: "Reverse charge (customer pays 5%)", rate: 0 },
  FCM5: { label: "Forward charge 5%", rate: 5 },
  FCM12: { label: "Forward charge 12%", rate: 12 },
  EXEMPT: { label: "Exempt / no GST", rate: 0 },
};
// The schema's payment_mode_enum.
export const PAY_MODES = { CASH: "Cash", NEFT: "NEFT", RTGS: "RTGS", BANK_TRANSFER: "IMPS / bank transfer", UPI: "UPI", CHEQUE: "Cheque", CARD: "Card" };

/**
 * GST on an invoice. Same state as the branch: CGST + SGST; else IGST.
 * Tax is worked out per line and added up, as the database does.
 * Returns {taxable, cgst, sgst, igst, roundOff, total}.
 */
export function invoiceTotals(lines, gstMode, branchState, placeOfSupply) {
  const rate = GST_MODES[gstMode]?.rate ?? 0;
  const inter = placeOfSupply !== branchState;
  let taxable = 0;
  let cgst = 0;
  let igst = 0;
  for (const l of lines) {
    const amount = r2(Number(l.quantity) * Number(l.rate));
    taxable = r2(taxable + amount);
    if (inter) igst = r2(igst + r2((amount * rate) / 100));
    else cgst = r2(cgst + r2((amount * rate) / 200));
  }
  const gross = r2(taxable + 2 * cgst + igst);
  const total = Math.round(gross);
  return { taxable, cgst, sgst: cgst, igst, roundOff: r2(total - gross), total };
}

// ======================================================= Supabase backend

// Order status: the schema's doc_status_enum <-> the words the pages use.
const ORDER_IN = { DRAFT: "OPEN", CONFIRMED: "OPEN", PARTIAL: "IN_PROGRESS", COMPLETED: "COMPLETED", CANCELLED: "CANCELLED" };
const ORDER_OUT = { OPEN: "CONFIRMED", IN_PROGRESS: "PARTIAL", COMPLETED: "COMPLETED", CANCELLED: "CANCELLED" };
const posted = (status) => (status === "CANCELLED" ? "CANCELLED" : "POSTED");
// Where a ledger entry's document is shown.
const SOURCE = { SALES_INVOICE: "sales_invoice", RECEIPT: "payment", PAYMENT: "payment", CONTRA: "payment", EXPENSE: "expense_voucher", JOURNAL: "journal_voucher" };
const NATURE_ORDER = ["CAPITAL", "LIABILITY", "ASSET", "INCOME", "EXPENSE"];

const supabaseBackend = {
  // The portal sign-in is the Supabase sign-in, so finance needs no separate one.
  async session() {
    const { data } = await (await client()).auth.getSession();
    return data.session?.user ?? null;
  },
  async signIn(email, password) {
    const { error } = await (await client()).auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  },
  async signOut() {
    await (await client()).auth.signOut();
  },
  async snapshot() {
    const c = await client();
    const all = (table, order) => allRows(() => c.from(table).select("*").order(order));
    const [items, groups, ledgers, orders, orderItems, invoices, invoiceItems, payments, allocations, expenses, expenseLines, entries] = await Promise.all([
      all("item", "item_id"), all("account_group", "group_id"), all("ledger", "ledger_id"),
      all("sales_order", "sales_order_id"), all("sales_order_item", "so_item_id"),
      all("sales_invoice", "sales_invoice_id"), all("sales_invoice_item", "si_item_id"),
      all("payment", "payment_id"), all("payment_allocation", "allocation_id"),
      all("expense_voucher", "expense_voucher_id"), all("expense_voucher_line", "line_id"),
      all("ledger_entry", "entry_id"),
    ]);
    const parties = portalDb.rows("party");
    const itemCode = new Map(items.map((i) => [i.item_id, i.item_code]));
    const partyOfLedger = new Map(parties.filter((p) => p.ledger_id).map((p) => [p.ledger_id, p.party_id]));
    const ledgerType = new Map(ledgers.map((l) => [l.ledger_id, l.ledger_type]));
    const today = dayOffset(0);
    const n = (v) => Number(v ?? 0);

    const firstLine = new Map();
    for (const l of orderItems) if (!firstLine.has(l.sales_order_id) || l.line_no < firstLine.get(l.sales_order_id).line_no) firstLine.set(l.sales_order_id, l);
    const invoiceStatus = new Map(invoices.map((i) => [i.sales_invoice_id, i.status]));
    const expenseLine = new Map();
    for (const l of expenseLines) if (!expenseLine.has(l.expense_voucher_id)) expenseLine.set(l.expense_voucher_id, l);
    const receipts = payments.filter((p) => p.payment_type === "RECEIPT");

    // One row per posted document, built from its ledger entries (for "recent entries").
    const vouchers = new Map();
    const shapedEntries = entries.map((e) => {
      const key = `${e.voucher_type}:${e.voucher_id}`;
      if (!vouchers.has(key)) {
        vouchers.set(key, { voucher_id: key, seq: e.entry_id, voucher_no: e.voucher_no, voucher_type: e.voucher_type, voucher_date: e.entry_date, branch_id: e.branch_id, narration: e.narration, source_table: SOURCE[e.voucher_type] ?? null, source_id: e.voucher_id, is_cancelled: false });
      }
      return { entry_id: e.entry_id, voucher_id: key, ledger_id: e.ledger_id, debit: n(e.debit), credit: n(e.credit), shipment_id: e.shipment_id ?? null,
        voucher_no: e.voucher_no, voucher_type: e.voucher_type, voucher_date: e.entry_date, fy: fyOf(e.entry_date), branch_id: e.branch_id, narration: e.narration,
        source_table: SOURCE[e.voucher_type] ?? null, source_id: e.voucher_id };
    });

    return shape({
      branches: portalDb.rows("branch"), parties, addresses: portalDb.rows("party_address"), shipments: portalDb.rows("shipment"),
      groups: groups.map((g) => ({ ...g, sort_order: NATURE_ORDER.indexOf(g.nature) * 1000 + g.group_id })).sort((a, b) => a.sort_order - b.sort_order),
      ledgers: ledgers.map((l) => ({
        ledger_id: l.ledger_id, ledger_name: l.ledger_name, group_id: l.group_id, party_id: partyOfLedger.get(l.ledger_id) ?? null, branch_id: l.branch_id,
        system_code: l.system_code ?? null, ledger_type: l.ledger_type, opening_balance: n(l.opening_balance), opening_side: l.opening_dr_cr === "C" ? "CR" : "DR",
        bank_account_no: l.account_number, bank_ifsc: l.ifsc_code, is_active: l.is_active !== false, created_at: l.created_at,
      })),
      orders: orders.map((o) => {
        const line = firstLine.get(o.sales_order_id);
        return {
          sales_order_id: o.sales_order_id, order_no: o.order_no, order_date: o.order_date, branch_id: o.branch_id, party_id: o.customer_id, customer_ref: o.customer_ref_no,
          from_city: o.from_city, to_city: o.to_city, vehicle_type: o.vehicle_type, goods_description: o.goods_description, rate_basis: o.rate_basis ?? "TRIP",
          rate: n(line?.rate ?? o.sub_total), quantity: n(line?.qty ?? 1), amount: n(o.sub_total), advance_terms: o.payment_terms, valid_until: o.valid_until,
          status: ORDER_IN[o.status] ?? "OPEN", remarks: o.remarks, created_at: o.created_at,
        };
      }),
      invoices: invoices.map((i) => {
        const balance = r2(n(i.grand_total) - n(i.received_amount) - n(i.returned_amount));
        return {
          invoice_id: i.sales_invoice_id, invoice_no: i.invoice_no, invoice_date: i.invoice_date, due_date: i.due_date ?? i.invoice_date, fy: fyOf(i.invoice_date),
          branch_id: i.branch_id, party_id: i.customer_id, sales_order_id: i.sales_order_id, place_of_supply: i.place_of_supply, gst_mode: i.gst_mode ?? (n(i.cgst_amount) + n(i.igst_amount) > 0 ? "FCM12" : "RCM"),
          taxable_amount: n(i.taxable_amount), cgst_amount: n(i.cgst_amount), sgst_amount: n(i.sgst_amount), igst_amount: n(i.igst_amount), round_off: n(i.round_off),
          total_amount: n(i.grand_total), status: posted(i.status), remarks: i.remarks, created_at: i.created_at,
          received_amount: n(i.received_amount), balance, days_overdue: Math.max(0, Math.round((new Date(today) - new Date(i.due_date ?? i.invoice_date)) / 86400000)),
        };
      }),
      lines: invoiceItems.map((l) => ({
        line_id: l.si_item_id, invoice_id: l.sales_invoice_id, shipment_id: l.shipment_id ?? null, line_type: itemCode.get(l.item_id) ?? "OTHER",
        description: l.description ?? "", sac_code: "996791", quantity: n(l.qty), rate: n(l.rate), amount: n(l.taxable_amount), is_active: invoiceStatus.get(l.sales_invoice_id) !== "CANCELLED",
      })),
      receipts: receipts.map((r) => ({
        receipt_id: r.payment_id, receipt_no: r.voucher_no, receipt_date: r.voucher_date, branch_id: r.branch_id, party_id: r.party_id, mode: r.payment_mode,
        deposit_ledger_id: r.to_ledger_id, amount: n(r.amount), tds_amount: n(r.tds_amount), reference_no: r.reference_no ?? r.cheque_no, reference_date: r.cheque_date,
        status: posted(r.status), remarks: r.narration, created_at: r.created_at,
      })),
      allocations: allocations.filter((a) => a.sales_invoice_id).map((a) => ({ allocation_id: a.allocation_id, receipt_id: a.payment_id, invoice_id: a.sales_invoice_id, amount: n(a.allocated_amount) })),
      // Payments made: money paid to anyone (payment, type PAYMENT) and expenses (expense_voucher).
      payments: [
        ...payments.filter((p) => p.payment_type === "PAYMENT").map((p) => ({
          payment_id: `payment:${p.payment_id}`, cancel_table: "payment", cancel_id: p.payment_id,
          payment_no: p.voucher_no, payment_date: p.voucher_date, branch_id: p.branch_id, paid_from_ledger_id: p.from_ledger_id, paid_to_ledger_id: p.to_ledger_id,
          shipment_id: p.shipment_id ?? null, mode: p.payment_mode, amount: n(p.amount), reference_no: p.reference_no ?? p.cheque_no, status: posted(p.status), remarks: p.narration, created_at: p.created_at,
        })),
        ...expenses.map((x) => ({
          payment_id: `expense_voucher:${x.expense_voucher_id}`, cancel_table: "expense_voucher", cancel_id: x.expense_voucher_id,
          payment_no: x.voucher_no, payment_date: x.voucher_date, branch_id: x.branch_id, paid_from_ledger_id: x.paid_from_ledger_id, paid_to_ledger_id: expenseLine.get(x.expense_voucher_id)?.expense_ledger_id ?? null,
          shipment_id: x.shipment_id ?? null, mode: ledgerType.get(x.paid_from_ledger_id) === "CASH" ? "CASH" : "BANK_TRANSFER", amount: n(x.total_amount), reference_no: x.paid_to,
          status: posted(x.status), remarks: x.narration, created_at: x.created_at,
        })),
      ],
      entries: shapedEntries,
      vouchers: [...vouchers.values()],
    });
  },
  createInvoice: async (p) => run((await client()).rpc("fin_create_invoice", { p })),
  createReceipt: async (p) => run((await client()).rpc("fin_create_receipt", { p })),
  createPayment: async (p) => run((await client()).rpc("fin_create_payment", { p })),
  /** table: sales_invoice, payment_receipt (a receipt), or the cancel_table of a payment made. */
  cancel: async (table, id) => run((await client()).rpc("fin_cancel", { p_table: table === "payment_receipt" ? "payment" : table, p_id: id })),
  async saveOrder(values, id) {
    const { advance_terms, status, ...rest } = values;
    const p = { ...rest, payment_terms: advance_terms, status: ORDER_OUT[status] ?? "CONFIRMED" };
    return run((await client()).rpc("fin_save_order", { p, p_id: id ?? null }));
  },
  saveLedger: async (values, id) => run((await client()).rpc("fin_save_ledger", { p: values, p_id: id ?? null })),
};

// ======================================================== Browser backend

const KEY = "globeexpress-finance-v1";

const GROUPS = [
  ["Capital Account", "LIABILITY"], ["Loans (Liability)", "LIABILITY"], ["Sundry Creditors", "LIABILITY"], ["Duties & Taxes", "LIABILITY"],
  ["Current Liabilities", "LIABILITY"], ["Fixed Assets", "ASSET"], ["Sundry Debtors", "ASSET"], ["Bank Accounts", "ASSET"], ["Cash-in-Hand", "ASSET"],
  ["Current Assets", "ASSET"], ["Direct Income", "INCOME"], ["Indirect Income", "INCOME"], ["Direct Expenses", "EXPENSE"], ["Indirect Expenses", "EXPENSE"],
];
const SYSTEM_LEDGERS = [
  ["Capital", "Capital Account", "CAPITAL"], ["Cash", "Cash-in-Hand", "CASH"], ["Bank", "Bank Accounts", "BANK"],
  ["Freight Income", "Direct Income", "FREIGHT_INCOME"], ["Detention & Other Charges", "Direct Income", "OTHER_INCOME"],
  ["Output CGST", "Duties & Taxes", "CGST_OUT"], ["Output SGST", "Duties & Taxes", "SGST_OUT"], ["Output IGST", "Duties & Taxes", "IGST_OUT"],
  ["TDS Receivable", "Current Assets", "TDS_RECEIVABLE"], ["Round Off", "Indirect Expenses", "ROUND_OFF"],
  ["Lorry Hire", "Direct Expenses", "LORRY_HIRE"], ["Diesel", "Direct Expenses", "DIESEL"], ["Toll", "Direct Expenses", "TOLL"],
  ["Driver Bata", "Direct Expenses", "DRIVER_BATA"], ["Loading & Unloading", "Direct Expenses", "LOADING"], ["Vehicle Maintenance", "Direct Expenses", "MAINTENANCE"],
  ["Salaries", "Indirect Expenses", "SALARIES"], ["Office Rent", "Indirect Expenses", "RENT"], ["Bank Charges", "Indirect Expenses", "BANK_CHARGES"],
];
const TABLE_PK = { ledger: "ledger_id", sales_order: "sales_order_id", sales_invoice: "invoice_id", sales_invoice_line: "line_id", payment_receipt: "receipt_id", receipt_allocation: "allocation_id", payment_voucher: "payment_id", voucher: "voucher_id", voucher_entry: "entry_id" };

function emptyBooks() {
  const now = new Date().toISOString();
  const books = { ledger_group: [], ledger: [], sales_order: [], sales_invoice: [], sales_invoice_line: [], payment_receipt: [], receipt_allocation: [], payment_voucher: [], voucher: [], voucher_entry: [], series: {}, seq: {} };
  GROUPS.forEach(([group_name, nature], i) => books.ledger_group.push({ group_id: i + 1, group_name, nature, sort_order: (i + 1) * 10 }));
  for (const [ledger_name, group, system_code] of SYSTEM_LEDGERS) {
    insert(books, "ledger", { ledger_name, group_id: books.ledger_group.find((g) => g.group_name === group).group_id, party_id: null, branch_id: null, system_code, opening_balance: 0, opening_side: "DR", bank_account_no: null, bank_ifsc: null, is_active: true, created_at: now });
  }
  return books;
}

function insert(books, table, row) {
  const pk = TABLE_PK[table];
  const id = (books.seq[table] = (books.seq[table] ?? 0) + 1);
  books[table].push({ [pk]: id, ...row });
  return id;
}

function loadBooks() {
  try {
    const books = JSON.parse(localStorage.getItem(KEY));
    if (books?.ledger) return books;
  } catch {
    /* start again */
  }
  const books = emptyBooks();
  seedSample(books);
  localStorage.setItem(KEY, JSON.stringify(books));
  return books;
}
/** Runs a change on a copy and saves it only if nothing failed, like a database transaction. */
function transact(change) {
  const books = loadBooks();
  const result = change(books);
  localStorage.setItem(KEY, JSON.stringify(books));
  return result;
}

const systemLedger = (books, code) => books.ledger.find((l) => l.system_code === code)?.ledger_id ?? fail(`Ledger ${code} is missing.`);

function partyLedger(books, partyId) {
  const found = books.ledger.find((l) => l.party_id === partyId);
  if (found) return found.ledger_id;
  const party = portalDb.get("party", partyId) ?? fail("Customer not found.");
  const group = books.ledger_group.find((g) => g.group_name === (party.party_type === "SUPPLIER" ? "Sundry Creditors" : "Sundry Debtors"));
  return insert(books, "ledger", { ledger_name: `${party.party_name} (${party.party_code})`, group_id: group.group_id, party_id: partyId, branch_id: null, system_code: null, opening_balance: 0, opening_side: "DR", bank_account_no: null, bank_ifsc: null, is_active: true, created_at: new Date().toISOString() });
}

function nextNo(books, branchId, type, date) {
  const branch = portalDb.get("branch", branchId) ?? fail("Choose a branch.");
  const fy = fyOf(date);
  const key = `${branchId}/${type}/${fy}`;
  const n = (books.series[key] = (books.series[key] ?? 0) + 1);
  return `${branch.branch_code}/${type}/${fy.slice(2)}/${String(n).padStart(4, "0")}`;
}

function writeVoucher(books, type, no, date, branchId, sourceTable, sourceId, narration, lines) {
  const kept = lines.map((l) => ({ ...l, debit: r2(l.debit ?? 0), credit: r2(l.credit ?? 0) })).filter((l) => l.debit > 0 || l.credit > 0);
  const diff = r2(kept.reduce((s, l) => s + l.debit - l.credit, 0));
  if (diff !== 0) fail(`The entry does not balance (difference ${diff}).`);
  const id = insert(books, "voucher", { voucher_no: no, voucher_type: type, voucher_date: date, fy: fyOf(date), branch_id: branchId, source_table: sourceTable, source_id: sourceId, narration, is_cancelled: false, created_at: new Date().toISOString() });
  for (const l of kept) insert(books, "voucher_entry", { voucher_id: id, ledger_id: l.ledger_id, debit: l.debit, credit: l.credit, shipment_id: l.shipment_id ?? null });
  return id;
}

/** Billing state code of a party: its default billing address, else the branch's state. */
function partyState(partyId, branchId) {
  const addr = portalDb.rows("party_address").filter((a) => a.party_id === partyId && a.address_type === "BILLING" && a.state_code).sort((a, b) => Number(b.is_default) - Number(a.is_default))[0];
  return addr?.state_code ?? portalDb.get("branch", branchId)?.state_code ?? "33";
}

function invoiceBalance(books, invoiceId) {
  const inv = books.sales_invoice.find((i) => i.invoice_id === invoiceId);
  const received = books.receipt_allocation
    .filter((a) => a.invoice_id === invoiceId && books.payment_receipt.find((r) => r.receipt_id === a.receipt_id)?.status === "POSTED")
    .reduce((s, a) => s + a.amount, 0);
  return r2(inv.total_amount - received);
}

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function localCreateInvoice(books, p) {
  if (!p.lines?.length) fail("Add at least one line.");
  const date = p.invoice_date || dayOffset(0);
  const branch = portalDb.get("branch", p.branch_id) ?? fail("Choose a branch.");
  const party = portalDb.get("party", p.party_id) ?? fail("Choose a customer.");
  const pos = p.place_of_supply || partyState(p.party_id, p.branch_id);
  const t = invoiceTotals(p.lines, p.gst_mode, branch.state_code ?? "33", pos);
  if (t.taxable <= 0) fail("The invoice total must be more than zero.");
  for (const l of p.lines) {
    if (l.shipment_id && (l.line_type ?? "FREIGHT") === "FREIGHT" && books.sales_invoice_line.some((x) => x.shipment_id === l.shipment_id && x.line_type === "FREIGHT" && x.is_active)) {
      fail(`Trip ${portalDb.get("shipment", l.shipment_id)?.shipment_no ?? l.shipment_id} has already been invoiced.`);
    }
  }
  const no = nextNo(books, p.branch_id, "INV", date);
  const id = insert(books, "sales_invoice", {
    invoice_no: no, invoice_date: date, due_date: addDays(date, party.credit_days ?? 0), fy: fyOf(date), branch_id: p.branch_id, party_id: p.party_id,
    sales_order_id: p.sales_order_id ?? null, place_of_supply: pos, gst_mode: p.gst_mode, taxable_amount: t.taxable, cgst_amount: t.cgst, sgst_amount: t.sgst,
    igst_amount: t.igst, round_off: t.roundOff, total_amount: t.total, status: "POSTED", remarks: p.remarks ?? null, voucher_id: null, created_at: new Date().toISOString(),
  });
  const lineRows = p.lines.map((l) => {
    const row = { invoice_id: id, shipment_id: l.shipment_id ?? null, line_type: l.line_type ?? "FREIGHT", description: l.description, sac_code: "996791", quantity: Number(l.quantity), rate: Number(l.rate), amount: r2(Number(l.quantity) * Number(l.rate)), is_active: true };
    insert(books, "sales_invoice_line", row);
    return row;
  });
  books.sales_invoice.find((i) => i.invoice_id === id).voucher_id = writeVoucher(books, "SALES", no, date, p.branch_id, "sales_invoice", id, `Invoice ${no}`, [
    { ledger_id: partyLedger(books, p.party_id), debit: t.total },
    ...lineRows.map((l) => ({ ledger_id: systemLedger(books, l.line_type === "FREIGHT" ? "FREIGHT_INCOME" : "OTHER_INCOME"), credit: l.amount, shipment_id: l.shipment_id })),
    { ledger_id: systemLedger(books, "CGST_OUT"), credit: t.cgst },
    { ledger_id: systemLedger(books, "SGST_OUT"), credit: t.sgst },
    { ledger_id: systemLedger(books, "IGST_OUT"), credit: t.igst },
    { ledger_id: systemLedger(books, "ROUND_OFF"), debit: Math.max(-t.roundOff, 0), credit: Math.max(t.roundOff, 0) },
  ]);
  const order = p.sales_order_id ? books.sales_order.find((o) => o.sales_order_id === p.sales_order_id) : null;
  if (order?.status === "OPEN") order.status = "IN_PROGRESS";
  return id;
}

function localCreateReceipt(books, p) {
  const date = p.receipt_date || dayOffset(0);
  const amount = r2(p.amount);
  const tds = r2(p.tds_amount ?? 0);
  if (!(amount > 0)) fail("Enter the amount received.");
  const allocs = (p.allocations ?? []).filter((a) => a.amount > 0);
  if (r2(allocs.reduce((s, a) => s + a.amount, 0)) > r2(amount + tds)) fail("You have allocated more than was received.");
  for (const a of allocs) {
    const inv = books.sales_invoice.find((i) => i.invoice_id === a.invoice_id);
    if (!inv || inv.party_id !== p.party_id || inv.status !== "POSTED" || invoiceBalance(books, a.invoice_id) < r2(a.amount)) {
      fail(`Invoice ${inv?.invoice_no ?? a.invoice_id} is not open for this customer, or the amount is more than is due.`);
    }
  }
  const no = nextNo(books, p.branch_id, "RCT", date);
  const id = insert(books, "payment_receipt", {
    receipt_no: no, receipt_date: date, branch_id: p.branch_id, party_id: p.party_id, mode: p.mode, deposit_ledger_id: p.deposit_ledger_id, amount, tds_amount: tds,
    reference_no: p.reference_no ?? null, reference_date: p.reference_date ?? null, status: "POSTED", remarks: p.remarks ?? null, voucher_id: null, created_at: new Date().toISOString(),
  });
  for (const a of allocs) insert(books, "receipt_allocation", { receipt_id: id, invoice_id: a.invoice_id, amount: r2(a.amount) });
  books.payment_receipt.find((r) => r.receipt_id === id).voucher_id = writeVoucher(books, "RECEIPT", no, date, p.branch_id, "payment_receipt", id,
    `Received from customer${p.reference_no ? ` · ${p.reference_no}` : ""}`, [
      { ledger_id: p.deposit_ledger_id, debit: amount },
      { ledger_id: systemLedger(books, "TDS_RECEIVABLE"), debit: tds },
      { ledger_id: partyLedger(books, p.party_id), credit: r2(amount + tds) },
    ]);
  return id;
}

function localCreatePayment(books, p) {
  const date = p.payment_date || dayOffset(0);
  const amount = r2(p.amount);
  if (!(amount > 0)) fail("Enter the amount paid.");
  if (p.paid_from_ledger_id === p.paid_to_ledger_id) fail("Paid from and paid to must be different ledgers.");
  const no = nextNo(books, p.branch_id, "PMT", date);
  const id = insert(books, "payment_voucher", {
    payment_no: no, payment_date: date, branch_id: p.branch_id, paid_from_ledger_id: p.paid_from_ledger_id, paid_to_ledger_id: p.paid_to_ledger_id,
    shipment_id: p.shipment_id ?? null, mode: p.mode, amount, reference_no: p.reference_no ?? null, status: "POSTED", remarks: p.remarks ?? null, voucher_id: null, created_at: new Date().toISOString(),
  });
  books.payment_voucher.find((x) => x.payment_id === id).voucher_id = writeVoucher(books, "PAYMENT", no, date, p.branch_id, "payment_voucher", id, p.remarks || "Payment", [
    { ledger_id: p.paid_to_ledger_id, debit: amount, shipment_id: p.shipment_id ?? null },
    { ledger_id: p.paid_from_ledger_id, credit: amount },
  ]);
  return id;
}

function localCancel(books, table, id) {
  const pk = TABLE_PK[table] ?? fail(`Cannot cancel ${table}.`);
  const row = books[table].find((r) => r[pk] === id) ?? fail("That record no longer exists.");
  if (table === "sales_invoice") {
    const paid = books.receipt_allocation.some((a) => a.invoice_id === id && books.payment_receipt.find((r) => r.receipt_id === a.receipt_id)?.status === "POSTED");
    if (paid) fail("Payments have been received against this invoice. Cancel those receipts first.");
    for (const l of books.sales_invoice_line) if (l.invoice_id === id) l.is_active = false;
  }
  row.status = "CANCELLED";
  for (const v of books.voucher) if (v.source_table === table && v.source_id === id) v.is_cancelled = true;
}

/** Sample finance records on the sample business, so the pages are not empty. */
function seedSample(books) {
  const branches = portalDb.rows("branch");
  const customer = portalDb.rows("party").find((p) => p.party_type !== "SUPPLIER");
  if (!branches.length || !customer) return;
  const [chn, mdu = branches[0]] = branches;
  const cash = systemLedger(books, "CASH");
  const bank = systemLedger(books, "BANK");
  const set = (code, amount, side) => Object.assign(books.ledger.find((l) => l.system_code === code), { opening_balance: amount, opening_side: side });
  set("CASH", 40000, "DR");
  set("BANK", 360000, "DR");
  const hdfc = books.ledger.find((l) => l.system_code === "BANK");
  Object.assign(hdfc, { ledger_name: "HDFC Bank - Current A/c", bank_account_no: "50200012345678", bank_ifsc: "HDFC0000123" });
  insert(books, "ledger", { ledger_name: "Cash - Madurai", group_id: books.ledger_group.find((g) => g.group_name === "Cash-in-Hand").group_id, party_id: null, branch_id: mdu.branch_id, system_code: null, opening_balance: 15000, opening_side: "DR", bank_account_no: null, bank_ifsc: null, is_active: true, created_at: new Date().toISOString() });
  const mduCash = books.ledger.at(-1).ledger_id;
  set("CAPITAL", 415000, "CR");

  insert(books, "sales_order", { order_no: nextNo(books, chn.branch_id, "ORD", dayOffset(-45)), order_date: dayOffset(-45), branch_id: chn.branch_id, party_id: customer.party_id, customer_ref: "PO-4471", from_city: "Chennai", to_city: "Bengaluru", vehicle_type: "TRUCK", goods_description: "Steel racks", rate_basis: "TRIP", rate: 18000, quantity: 4, amount: 72000, advance_terms: "Nil, 30 days credit", valid_until: dayOffset(60), status: "OPEN", remarks: null, created_at: new Date().toISOString() });
  const order = books.seq.sales_order;
  insert(books, "sales_order", { order_no: nextNo(books, mdu.branch_id, "ORD", dayOffset(-3)), order_date: dayOffset(-3), branch_id: mdu.branch_id, party_id: customer.party_id, customer_ref: null, from_city: "Madurai", to_city: "Chennai", vehicle_type: "TRUCK", goods_description: "Rice bags", rate_basis: "TONNE", rate: 1250, quantity: 9, amount: 11250, advance_terms: null, valid_until: dayOffset(27), status: "OPEN", remarks: null, created_at: new Date().toISOString() });

  const inv1 = localCreateInvoice(books, { branch_id: chn.branch_id, party_id: customer.party_id, invoice_date: dayOffset(-40), gst_mode: "FCM12", sales_order_id: order, lines: [{ description: "Freight Chennai to Bengaluru, steel racks (TN-09-CX-4410)", quantity: 1, rate: 18000, line_type: "FREIGHT" }, { description: "Detention, 1 day at Bengaluru", quantity: 1, rate: 1500, line_type: "DETENTION" }] });
  const inv2 = localCreateInvoice(books, { branch_id: chn.branch_id, party_id: customer.party_id, invoice_date: dayOffset(-18), gst_mode: "FCM12", sales_order_id: order, lines: [{ description: "Freight Chennai to Bengaluru, steel racks", quantity: 1, rate: 18000, line_type: "FREIGHT" }] });
  const trip = portalDb.rows("shipment").find((s) => s.freight_amount > 0 && s.to_party_id === customer.party_id && s.status !== "CANCELLED");
  if (trip) localCreateInvoice(books, { branch_id: trip.branch_id, party_id: customer.party_id, invoice_date: dayOffset(-2), gst_mode: "RCM", lines: [{ shipment_id: trip.shipment_id, description: `Freight, trip ${trip.shipment_no} (${trip.goods_description ?? "goods"})`, quantity: 1, rate: trip.freight_amount, line_type: "FREIGHT" }] });
  localCreateInvoice(books, { branch_id: mdu.branch_id, party_id: customer.party_id, invoice_date: dayOffset(-75), gst_mode: "FCM5", lines: [{ description: "Freight Madurai to Chennai, rice bags 9 t", quantity: 9, rate: 1250, line_type: "FREIGHT" }] });

  const total1 = books.sales_invoice.find((i) => i.invoice_id === inv1).total_amount;
  localCreateReceipt(books, { branch_id: chn.branch_id, party_id: customer.party_id, receipt_date: dayOffset(-8), mode: "NEFT", deposit_ledger_id: bank, amount: total1 - 195, tds_amount: 195, reference_no: "HDFCN52611823344", allocations: [{ invoice_id: inv1, amount: total1 }] });
  localCreateReceipt(books, { branch_id: chn.branch_id, party_id: customer.party_id, receipt_date: dayOffset(-1), mode: "UPI", deposit_ledger_id: bank, amount: 5000, tds_amount: 0, reference_no: "UPI 6123 8890", allocations: [{ invoice_id: inv2, amount: 5000 }] });

  localCreatePayment(books, { branch_id: chn.branch_id, payment_date: dayOffset(-11), paid_from_ledger_id: bank, paid_to_ledger_id: systemLedger(books, "LORRY_HIRE"), shipment_id: portalDb.rows("shipment").find((s) => s.transporter_id)?.shipment_id ?? null, mode: "NEFT", amount: 1200, reference_no: "HDFCN52611800012", remarks: "Lorry hire to Sri Murugan Transports" });
  localCreatePayment(books, { branch_id: chn.branch_id, payment_date: dayOffset(-1), paid_from_ledger_id: cash, paid_to_ledger_id: systemLedger(books, "DIESEL"), shipment_id: portalDb.rows("shipment").find((s) => s.status === "IN_TRANSIT")?.shipment_id ?? null, mode: "CASH", amount: 14500, reference_no: null, remarks: "Diesel, Bengaluru trip" });
  localCreatePayment(books, { branch_id: chn.branch_id, payment_date: dayOffset(-1), paid_from_ledger_id: cash, paid_to_ledger_id: systemLedger(books, "TOLL"), shipment_id: portalDb.rows("shipment").find((s) => s.status === "IN_TRANSIT")?.shipment_id ?? null, mode: "CASH", amount: 2340, reference_no: null, remarks: "FASTag top-up" });
  localCreatePayment(books, { branch_id: mdu.branch_id, payment_date: dayOffset(-6), paid_from_ledger_id: mduCash, paid_to_ledger_id: systemLedger(books, "RENT"), shipment_id: null, mode: "CASH", amount: 12000, reference_no: null, remarks: "Madurai office rent" });
}

const localBackend = {
  session: async () => ({ email: "local" }),
  signIn: async () => {},
  signOut: async () => {},
  async snapshot() {
    const books = loadBooks();
    const vouchers = books.voucher;
    const live = new Map(vouchers.filter((v) => !v.is_cancelled).map((v) => [v.voucher_id, v]));
    const entries = books.voucher_entry.filter((e) => live.has(e.voucher_id)).map((e) => {
      const v = live.get(e.voucher_id);
      return { ...e, voucher_no: v.voucher_no, voucher_type: v.voucher_type, voucher_date: v.voucher_date, fy: v.fy, branch_id: v.branch_id, narration: v.narration, source_table: v.source_table, source_id: v.source_id };
    });
    const today = dayOffset(0);
    const invoices = books.sales_invoice.map((i) => {
      const balance = invoiceBalance(books, i.invoice_id);
      const overdue = Math.max(0, Math.round((new Date(today) - new Date(i.due_date)) / 86400000));
      return { ...i, received_amount: r2(i.total_amount - balance), balance, days_overdue: overdue };
    });
    return shape({
      branches: portalDb.rows("branch"), parties: portalDb.rows("party"), addresses: portalDb.rows("party_address"), shipments: portalDb.rows("shipment"),
      groups: books.ledger_group, ledgers: books.ledger, orders: books.sales_order, invoices, lines: books.sales_invoice_line, receipts: books.payment_receipt,
      allocations: books.receipt_allocation, payments: books.payment_voucher, entries, vouchers,
    });
  },
  createInvoice: async (p) => transact((b) => localCreateInvoice(b, p)),
  createReceipt: async (p) => transact((b) => localCreateReceipt(b, p)),
  createPayment: async (p) => transact((b) => localCreatePayment(b, p)),
  cancel: async (table, id) => transact((b) => localCancel(b, table, id)),
  async saveOrder(values, id) {
    return transact((b) => {
      const amount = r2(values.rate * values.quantity);
      if (id) {
        Object.assign(b.sales_order.find((o) => o.sales_order_id === id) ?? fail("That order no longer exists."), values, { amount });
        return id;
      }
      return insert(b, "sales_order", { ...values, amount, order_no: nextNo(b, values.branch_id, "ORD", values.order_date), created_at: new Date().toISOString() });
    });
  },
  async saveLedger(values, id) {
    return transact((b) => {
      if (b.ledger.some((l) => l.ledger_id !== id && l.ledger_name.toLowerCase() === values.ledger_name.toLowerCase())) fail("Another ledger already has this name.");
      if (id) {
        Object.assign(b.ledger.find((l) => l.ledger_id === id) ?? fail("That ledger no longer exists."), values);
        return id;
      }
      return insert(b, "ledger", { ...values, party_id: null, system_code: null, created_at: new Date().toISOString() });
    });
  },
  /** Puts the sample finance records back. */
  reset: () => localStorage.removeItem(KEY),
};

// ================================================================ Shared

/** Indexes a snapshot the way every page needs it. */
function shape(s) {
  const byId = (rows, pk) => new Map(rows.map((r) => [r[pk], r]));
  const parties = s.parties.map((p) => {
    const billing = s.addresses.filter((a) => a.party_id === p.party_id && a.address_type === "BILLING").sort((a, b) => Number(b.is_default) - Number(a.is_default))[0];
    return { ...p, billing, state_code: billing?.state_code ?? null };
  });
  const addr = byId(s.addresses, "address_id");
  const branch = byId(s.branches, "branch_id");
  const trips = s.shipments.map((t) => ({
    ...t,
    party_id: t.to_party_id ?? t.from_party_id,
    from_city: addr.get(t.from_address_id)?.city ?? branch.get(t.branch_id)?.city ?? null,
    to_city: addr.get(t.to_address_id)?.city ?? null,
  }));
  const billedTrips = new Set(s.lines.filter((l) => l.shipment_id && l.line_type === "FREIGHT" && l.is_active !== false).map((l) => l.shipment_id));
  return {
    ...s,
    parties, trips, billedTrips,
    branch, party: byId(parties, "party_id"), trip: byId(trips, "shipment_id"), group: byId(s.groups, "group_id"), ledger: byId(s.ledgers, "ledger_id"),
    order: byId(s.orders, "sales_order_id"), invoice: byId(s.invoices, "invoice_id"),
    ledgerOfParty: new Map(s.ledgers.filter((l) => l.party_id).map((l) => [l.party_id, l])),
  };
}

const backend = MODE === "supabase" ? supabaseBackend : localBackend;
export const fin = backend;

/** Signed opening balance of a ledger (positive = debit). It counts for the ledger's own branch, or for "all branches" when it has none. */
export function openingOf(ledger, branchId = null) {
  if (branchId && ledger.branch_id !== branchId) return 0;
  return (ledger.opening_side === "DR" ? 1 : -1) * Number(ledger.opening_balance ?? 0);
}

/** Signed balance of a ledger (positive = debit), optionally for one branch, and from / to a date (from = movement only). */
export function ledgerBalance(snap, ledgerId, { branchId = null, from = null, to = null } = {}) {
  let sum = from ? 0 : openingOf(snap.ledger.get(ledgerId), branchId);
  for (const e of snap.entries) {
    if (e.ledger_id !== ledgerId) continue;
    if (branchId && e.branch_id !== branchId) continue;
    if (from && e.voucher_date < from) continue;
    if (to && e.voucher_date > to) continue;
    sum += Number(e.debit) - Number(e.credit);
  }
  return r2(sum);
}
