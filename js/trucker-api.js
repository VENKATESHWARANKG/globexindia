// Data layer for the Truck Captain pages.
//
// A captain is a fleet company (transporter) row matched by mobile number;
// trucks are that company's vehicles and trips are its shipments. Expenses and
// documents are the captain's own notes.
//
//   * With Supabase set up (js/supabase-config.js) the captain signs in with
//     their mobile number and a password, and everything goes through the
//     cap_* database functions (supabase/migrations/004_customer_captain.sql),
//     which only ever touch the signed-in captain's own records.
//   * Otherwise everything is kept in this browser (localStorage),
//     in the record set the company and customer pages share, and the mobile
//     number alone signs in.
//
// The pages only ever call the functions on `api` below.

import { db, nextStatus, setTripStatus, tripView, dayOffset, raiseTicket, ticketView } from "./company-store.js";
// import { CONFIGURED, mobileAuth, rpc } from "./supabase-client.js";

export { dayOffset };
export const VEHICLE_TYPES = {
  TRUCK: "Truck",
  TRAILER: "Tractor-trailer",
  CONTAINER: "Container carrier",
  MINI_TRUCK: "Mini truck",
  TEMPO: "Tempo",
  VAN: "Van",
};
export const EXPENSE_TYPES = {
  FUEL: "Fuel",
  TOLL: "Toll",
  WEIGHBRIDGE: "Weighbridge",
  REPAIR: "Repair and maintenance",
  TYRES: "Tyres",
  RENT: "Rent / parking",
  DRIVER: "Driver allowance (bata)",
  LOADING: "Loading / unloading",
  OTHER: "Other",
};
export const DOC_TYPES = {
  LICENCE: "Driving licence",
  RC: "RC book",
  INSURANCE: "Insurance",
  FITNESS: "Fitness certificate",
  PERMIT: "Permit",
  PUC: "PUC",
  ROAD_TAX: "Road tax",
};

/** 'tn 09 ab 1234' -> 'TN-09-AB-1234'. Returns "" when it is not a vehicle number. */
export function cleanVehicleNumber(value) {
  const v = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  let m = v.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (m) return [m[1], m[2].padStart(2, "0"), m[3], m[4]].filter(Boolean).join("-");
  m = v.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
  if (m) return m.slice(1).join("-");
  return "";
}

const fail = (message) => {
  throw new Error(message);
};

// --------------------------------------------------------- Browser storage

// The captain's sign-in and private notes. Company records live in company-store.js.
const KEY = "globeexpress-trucker";
const uid = () => crypto.randomUUID();
const fresh = () => ({ session: null, accounts: {} });
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? fresh();
  } catch {
    return fresh();
  }
};
const save = (state) => localStorage.setItem(KEY, JSON.stringify(state));

/** The signed-in captain's fleet company row, or null before registration. */
const transporter = () => {
  const mobile = load().session;
  return mobile ? db.rows("transporter").find((t) => t.mobile_number === mobile) ?? null : null;
};
const mine = () => transporter() || fail("Please complete your registration first.");
/** The captain's private lists (expenses, documents), created on first use. */
const notes = (state) => {
  if (!state.session) fail("Please sign in first.");
  const own = (state.accounts[state.session] ??= {});
  own.expenses ??= [];
  own.documents ??= [];
  return own;
};
const profileOf = (t, state) => ({
  transporter_id: t.transporter_id,
  business_name: t.transporter_name,
  owner_name: t.contact_person ?? t.transporter_name,
  mobile_number: t.mobile_number,
  address: t.address,
  tax_number: t.tax_number,
  kyc_status: state.accounts[t.mobile_number]?.kyc_status ?? "PENDING",
  is_active: t.is_active,
});

const OPEN_STATES = ["PLANNED", "LOADING", "IN_TRANSIT", "UNLOADING"];
/** A booking no truck has taken yet. */
const isOpenLoad = (s) => s.status === "PLANNED" && !s.vehicle_id && !s.transporter_id;

function newVehicle(transporterId, v) {
  const number = cleanVehicleNumber(v.vehicle_number) || fail("Enter a valid vehicle number, for example TN-09-AB-1234.");
  if (!VEHICLE_TYPES[v.vehicle_type]) fail("Choose a vehicle type.");
  if (db.rows("vehicle").some((x) => x.vehicle_number === number)) fail(`Vehicle ${number} is already registered. Please contact the office if this is your truck.`);
  const id = db.insert("vehicle", {
    vehicle_number: number, vehicle_type: v.vehicle_type, make_model: v.make_model || null, ownership: "HIRED", transporter_id: transporterId,
    home_branch_id: null, capacity_kg: v.capacity_kg ?? null, chassis_number: null, engine_number: null, fuel_type: "DIESEL", is_active: true,
  });
  return db.get("vehicle", id);
}

const local = {
  /** Remembers the mobile number as the signed-in captain. No password check in the browser. */
  async signIn(mobile) {
    const state = load();
    state.session = mobile;
    save(state);
  },
  async signUp(mobile) {
    return local.signIn(mobile);
  },
  async mobile() {
    return load().session;
  },
  async signOut() {
    const state = load();
    state.session = null;
    save(state);
  },
  async me() {
    const t = transporter();
    return t ? profileOf(t, load()) : null;
  },
  async vehicles() {
    const t = transporter();
    return t ? db.rows("vehicle").filter((v) => v.transporter_id === t.transporter_id) : [];
  },

  // ---- Goods and trips
  /** Customer bookings that are waiting for a truck. */
  async loads() {
    mine();
    return db.rows("shipment").filter(isOpenLoad).map((s) => {
      const t = tripView(s);
      return { id: t.id, customer: t.customer, from: t.from, to: t.to, goods: t.goods, weight_t: t.weight_t, truck: t.truck_needed, distance_km: t.distance_km, freight: t.freight, pickup_date: t.date };
    });
  },
  /** Takes a booking for one of the captain's trucks. The trip stays planned until loading starts. */
  async acceptLoad(loadId, vehicleId) {
    const me = mine();
    const load = db.get("shipment", loadId);
    if (!load || !isOpenLoad(load)) fail("That load is no longer available.");
    const vehicle = db.rows("vehicle").find((v) => v.transporter_id === me.transporter_id && String(v.vehicle_id) === String(vehicleId)) || fail("Choose one of your trucks.");
    if (db.rows("shipment").some((s) => s.vehicle_id === vehicle.vehicle_id && OPEN_STATES.includes(s.status)))
      fail(`${vehicle.vehicle_number} is already on a trip. Deliver it first or choose another truck.`);
    db.update("shipment", loadId, { vehicle_id: vehicle.vehicle_id, transporter_id: me.transporter_id });
  },
  /** Moves one of the captain's trips to its next status (loading, in transit, unloading, delivered). */
  async advanceTrip(tripId) {
    const me = mine();
    const trip = db.get("shipment", tripId);
    if (!trip || trip.transporter_id !== me.transporter_id) fail("Trip not found.");
    const next = nextStatus(trip.status) || fail("This trip is already closed.");
    setTripStatus(tripId, next, "Updated by the truck captain");
    return next;
  },
  async trips() {
    const me = mine();
    return db.rows("shipment").filter((s) => s.transporter_id === me.transporter_id).map(tripView);
  },

  // ---- Complaint tickets: they appear on the company Complaint tickets page
  async raiseTicket(f) {
    const me = mine();
    const trip = f.trip_id ? db.get("shipment", Number(f.trip_id)) : null;
    if (f.trip_id && (!trip || trip.transporter_id !== me.transporter_id)) fail("Trip not found.");
    const id = raiseTicket({ raised_from: "CAPTAIN", raised_by_name: me.contact_person || me.transporter_name, mobile_number: me.mobile_number, transporter_id: me.transporter_id, shipment_id: trip?.shipment_id, category: f.category, subject: f.subject, description: f.description });
    return ticketView(db.get("support_ticket", id));
  },
  /** The captain's own tickets, newest first, with the office's reply. */
  async tickets() {
    const me = mine();
    return db.rows("support_ticket").filter((t) => t.raised_from === "CAPTAIN" && t.transporter_id === me.transporter_id).sort((a, b) => b.ticket_id - a.ticket_id).map(ticketView);
  },

  // ---- Profile
  async updateProfile(f) {
    const me = mine();
    db.update("transporter", me.transporter_id, {
      contact_person: f.owner_name,
      transporter_name: f.business_name || f.owner_name,
      address: f.address,
      tax_number: f.tax_number || null,
    });
    return local.me();
  },

  // ---- Expenses
  async expenses() {
    return notes(load()).expenses;
  },
  async addExpense(e) {
    const state = load();
    notes(state).expenses.push({ id: `E-${uid()}`, ...e });
    save(state);
  },
  async deleteExpense(id) {
    const state = load();
    const own = notes(state);
    own.expenses = own.expenses.filter((e) => e.id !== id);
    save(state);
  },

  // ---- Documents (details only: the file itself is not uploaded anywhere yet)
  async documents() {
    return notes(load()).documents;
  },
  async addDocument(d) {
    const state = load();
    notes(state).documents.push({ id: `D-${uid()}`, ...d });
    save(state);
  },
  async deleteDocument(id) {
    const state = load();
    const own = notes(state);
    own.documents = own.documents.filter((d) => d.id !== id);
    save(state);
  },
  async addVehicle(v) {
    return newVehicle(mine().transporter_id, v);
  },
  async register(f) {
    const mobile = load().session || fail("Please sign in first.");
    if (transporter()) fail("You are already registered.");
    // Check the truck before creating anything, so a bad number leaves no half-made record.
    const number = cleanVehicleNumber(f.vehicle_number) || fail("Enter a valid vehicle number, for example TN-09-AB-1234.");
    if (db.rows("vehicle").some((x) => x.vehicle_number === number)) fail(`Vehicle ${number} is already registered. Please contact the office if this is your truck.`);
    const id = db.insert("transporter", {
      transporter_name: f.business_name || f.owner_name, tax_number: f.tax_number || null, contact_person: f.owner_name,
      mobile_number: mobile, address: f.address, party_id: null, is_active: true,
    });
    newVehicle(id, f);
    return local.me();
  },
};

// The same calls against Supabase. The database checks every value again.
// API call switched off: the site keeps its data in this browser (localStorage).
// const note = (kind) => ({
//   list: () => rpc("cap_notes", { p_kind: kind }),
//   add: (data) => rpc("cap_add_note", { p_kind: kind, p_data: data }),
//   remove: (id) => rpc("cap_delete_note", { p_id: id }),
// });
// const expenseNotes = note("EXPENSE");
// const documentNotes = note("DOCUMENT");
// const truck = (v) => ({ ...v, vehicle_number: cleanVehicleNumber(v.vehicle_number) || fail("Enter a valid vehicle number, for example TN-09-AB-1234.") });
// const remote = {
//   signIn: (mobile, password) => mobileAuth.signIn(mobile, password),
//   signUp: (mobile, password) => mobileAuth.signUp(mobile, password),
//   mobile: () => mobileAuth.mobile(),
//   signOut: () => mobileAuth.signOut(),
//   me: () => rpc("cap_me"),
//   vehicles: () => rpc("cap_vehicles"),
//   loads: () => rpc("cap_loads"),
//   acceptLoad: (loadId, vehicleId) => rpc("cap_accept_load", { p_load: loadId, p_vehicle: Number(vehicleId) || fail("Choose one of your trucks.") }),
//   advanceTrip: (tripId) => rpc("cap_advance_trip", { p_trip: tripId }),
//   trips: () => rpc("cap_trips"),
//   raiseTicket: (f) => rpc("cap_raise_ticket", { p: f }),
//   tickets: () => rpc("cap_tickets"),
//   updateProfile: (f) => rpc("cap_update_profile", { p: f }),
//   expenses: expenseNotes.list,
//   addExpense: expenseNotes.add,
//   deleteExpense: expenseNotes.remove,
//   documents: documentNotes.list,
//   addDocument: documentNotes.add,
//   deleteDocument: documentNotes.remove,
//   addVehicle: async (v) => rpc("cap_add_vehicle", { p: truck(v) }),
//   register: async (f) => rpc("cap_register", { p: truck(f) }),
// };

// export const api = CONFIGURED ? remote : local;
export const api = local;

// ------------------------------------------------------------------ Routing

const PATHS = { login: "../login/", register: "../sigin/", dashboard: "../dashboard/" };

/**
 * Sends the visitor to the page that matches their state and returns null, or
 * returns { mobile, profile } when they are already on the right page.
 *   not signed in            -> login
 *   signed in, no profile    -> register
 *   signed in and registered -> dashboard
 */
export async function guard(page) {
  const mobile = await api.mobile();
  const profile = mobile ? await api.me() : null;
  const target = !mobile ? "login" : profile ? "dashboard" : "register";
  if (target !== page) {
    location.replace(PATHS[target]);
    return null;
  }
  return { mobile, profile };
}

export const go = (page) => location.assign(PATHS[page]);

/** Shows the page (hidden while the guard runs). */
export function reveal() {
  document.body.classList.remove("tk-wait");
}

export const formatMobile = (m) => `+91 ${m.slice(0, 5)} ${m.slice(5)}`;

/** If a page cannot work out who is signed in, say so instead of staying blank. */
export function pageError(error) {
  console.error(error);
  const note = document.createElement("p");
  note.className = "tk-empty";
  note.textContent = "We could not load this page. Please refresh.";
  document.querySelector("main").replaceChildren(note);
  reveal();
  return null;
}
