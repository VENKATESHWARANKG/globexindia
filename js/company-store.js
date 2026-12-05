// Storage for the company portal.
//
// There is no backend yet: rows are kept in this browser's localStorage, seeded
// once with sample rows. Nothing is sent anywhere. To connect a real database
// later, replace the functions exported here; the pages only call these.
import { TABLES, ROLES } from "./company-schema.js";
import { sampleData } from "./company-sample.js";

// One shared record set for the company, customer and trucker portals.
const KEY = "globeexpress-data-v2";

function load() {
  try {
    const state = JSON.parse(localStorage.getItem(KEY));
    if (state?.data) return state;
  } catch {
    /* fall through to a fresh copy */
  }
  const data = sampleData();
  const seq = {};
  for (const [name, def] of Object.entries(TABLES)) {
    data[name] ??= [];
    seq[name] = Math.max(0, ...data[name].map((r) => r[def.pk]));
  }
  return { session: null, data, seq };
}
const save = (state) => localStorage.setItem(KEY, JSON.stringify(state));

export const session = {
  /** The signed-in user's row, or null. Signing in again is needed if the user was removed or switched off. */
  get() {
    const state = load();
    if (!state.session) return null;
    const user = state.data.app_user.find((u) => u.user_id === state.session.user_id);
    return user?.is_active ? user : null;
  },
  /**
   * Signs in the active user with this email. There is no password check yet:
   * the password is validated for format on the login page and never stored.
   */
  signIn(email) {
    const state = load();
    const user = state.data.app_user.find((u) => u.email === email);
    if (!user) throw new Error("No user has this email. Ask an admin to add you.");
    if (!user.is_active) throw new Error("This user has been switched off. Ask an admin.");
    state.session = { user_id: user.user_id };
    save(state);
    return user;
  },
  signOut() {
    const state = load();
    state.session = null;
    save(state);
  },
};

/** Table names a user may open. */
export function pagesFor(user) {
  if (!user) return [];
  if (user.role === "ADMIN") return Object.keys(TABLES);
  return (user.pages ?? []).filter((name) => TABLES[name] && !TABLES[name].adminOnly);
}
/** The rows of a table that a user's role is limited to (all rows for most roles). */
export function visibleRows(user, table) {
  const scope = ROLES[user?.role]?.scope?.[table];
  const rows = db.rows(table);
  return scope ? rows.filter(scope) : rows;
}

export const db = {
  rows: (table) => load().data[table] ?? [],
  get: (table, id) => db.rows(table).find((r) => r[TABLES[table].pk] === id) ?? null,
  insert(table, values) {
    const state = load();
    const id = (state.seq[table] = (state.seq[table] ?? 0) + 1);
    state.data[table].push({ [TABLES[table].pk]: id, ...values });
    save(state);
    return id;
  },
  update(table, id, values) {
    const state = load();
    const row = state.data[table].find((r) => r[TABLES[table].pk] === id);
    if (!row) throw new Error("That record no longer exists.");
    Object.assign(row, values);
    save(state);
  },
  /** Rows in other tables that point at this one, split by whether they go with it. */
  references(table, id) {
    const blocking = [];
    const cascading = [];
    for (const [name, def] of Object.entries(TABLES)) {
      for (const col of def.columns) {
        if (col.ref !== table) continue;
        const count = db.rows(name).filter((r) => r[col.name] === id).length;
        if (count) (col.cascade ? cascading : blocking).push({ table: name, column: col.name, count });
      }
    }
    return { blocking, cascading };
  },
  /** Deletes a row and the child rows that the schema says go with it. */
  remove(table, id) {
    const { blocking, cascading } = db.references(table, id);
    if (blocking.length) throw new Error("This record is still in use.");
    for (const child of cascading) {
      for (const row of db.rows(child.table).filter((r) => r[child.column] === id)) {
        db.remove(child.table, row[TABLES[child.table].pk]);
      }
    }
    const state = load();
    state.data[table] = state.data[table].filter((r) => r[TABLES[table].pk] !== id);
    save(state);
  },
  /** Puts the sample rows back. Everyone is signed out. */
  reset() {
    localStorage.removeItem(KEY);
  },
};

/** YYYY-MM-DD for today plus `days`, in local time. */
export function dayOffset(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------- Trip helpers
// Shared by the company, customer and trucker portals so a booking and its
// status look the same everywhere.

export const TRIP_FLOW = ["PLANNED", "LOADING", "IN_TRANSIT", "UNLOADING", "DELIVERED"];
export const TRIP_LABELS = { PLANNED: "Planned", LOADING: "Loading", IN_TRANSIT: "In transit", UNLOADING: "Unloading", DELIVERED: "Delivered", CANCELLED: "Cancelled" };
export const nextStatus = (status) => TRIP_FLOW[TRIP_FLOW.indexOf(status) + 1] ?? null;
const EVENT_FOR = { LOADING: "LOADING_STARTED", IN_TRANSIT: "DISPATCHED", UNLOADING: "UNLOADING_STARTED", DELIVERED: "DELIVERED" };

const nowLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/** Next free trip number for a branch, like CHN/SH/26-27/0007. */
function nextTripNo(branchId) {
  const branch = db.get("branch", branchId);
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; // financial year starts in April
  const prefix = `${branch?.branch_code ?? "GE"}/SH/${String(start).slice(2)}-${String(start + 1).slice(2)}/`;
  const used = db.rows("shipment").map((s) => s.shipment_no).filter((n) => n.startsWith(prefix)).map((n) => Number(n.slice(prefix.length)) || 0);
  return prefix + String(Math.max(0, ...used) + 1).padStart(4, "0");
}

/** Reuses the party's matching address or adds a new shipping address. Returns its id. */
function addressId(partyId, line, city) {
  const same = (a, b) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  const found = db.rows("party_address").find((a) => a.party_id === partyId && same(a.city, city) && same(a.address_line1, line));
  if (found) return found.address_id;
  return db.insert("party_address", { party_id: partyId, address_type: "SHIPPING", address_line1: line || null, address_line2: null, area: null, city, district: null, state: null, state_code: null, pincode: null, is_default: false });
}

/**
 * Creates a planned trip for a customer: used by the customer portal and when
 * a lead is converted. Returns the new shipment_id.
 */
export function bookTrip({ party_id, from, to, goods, weight_kg, vehicle_type, pickup_date, remarks, source, freight }) {
  const branch = db.rows("branch").find((b) => b.is_head_office) ?? db.rows("branch")[0];
  if (!branch) throw new Error("Bookings are not open yet. Please contact the office.");
  return db.insert("shipment", {
    shipment_no: nextTripNo(branch.branch_id), shipment_date: pickup_date, shipment_type: "CUSTOMER_DELIVERY", branch_id: branch.branch_id,
    from_party_id: party_id, from_address_id: addressId(party_id, from.line, from.city),
    to_party_id: party_id, to_address_id: addressId(party_id, to.line, to.city),
    vehicle_id: null, driver_id: null, transporter_id: null, lr_number: null, eway_bill_no: null, eway_bill_date: null,
    total_packages: null, total_weight_kg: weight_kg ?? null, freight_amount: freight ?? 0, freight_paid_by: "CUSTOMER",
    odometer_start: null, odometer_end: null, dispatched_at: null, expected_at: null, delivered_at: null, received_by_name: null,
    goods_description: goods || null, required_vehicle_type: vehicle_type || null, distance_km: null, source,
    status: "PLANNED", remarks: remarks || null,
  });
}

/** Moves a trip to a new status, stamps the times and adds a trip event. */
export function setTripStatus(shipmentId, status, note) {
  const trip = db.get("shipment", shipmentId);
  if (!trip) throw new Error("Trip not found.");
  const changes = { status };
  if (status === "IN_TRANSIT" && !trip.dispatched_at) changes.dispatched_at = nowLocal();
  if (status === "DELIVERED" && !trip.delivered_at) changes.delivered_at = nowLocal();
  db.update("shipment", shipmentId, changes);
  if (EVENT_FOR[status]) {
    db.insert("shipment_event", { shipment_id: shipmentId, event_type: EVENT_FOR[status], event_time: nowLocal(), location: null, done_by_id: null, loader_count: null, loading_charges: 0, remarks: note ?? null });
  }
}

/** A trip with the names and places looked up, for showing in any portal. */
export function tripView(trip) {
  const city = (id) => (id ? db.get("party_address", id)?.city ?? null : null);
  const party = db.get("party", trip.to_party_id ?? trip.from_party_id);
  return {
    id: trip.shipment_id, trip_no: trip.shipment_no, date: trip.shipment_date, status: trip.status,
    customer: party?.party_name ?? "-", from: city(trip.from_address_id) ?? db.get("branch", trip.branch_id)?.city ?? "-", to: city(trip.to_address_id) ?? "-",
    goods: trip.goods_description, weight_t: trip.total_weight_kg != null ? trip.total_weight_kg / 1000 : null,
    truck_needed: trip.required_vehicle_type, distance_km: trip.distance_km, freight: trip.freight_amount ?? 0,
    vehicle_number: trip.vehicle_id ? db.get("vehicle", trip.vehicle_id)?.vehicle_number ?? null : null,
    driver_name: trip.driver_id ? db.get("driver", trip.driver_id)?.driver_name ?? null : null,
    transporter_name: trip.transporter_id ? db.get("transporter", trip.transporter_id)?.transporter_name ?? null : null,
    dispatched_at: trip.dispatched_at, expected_at: trip.expected_at, delivered_at: trip.delivered_at,
  };
}
