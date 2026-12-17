// Data layer for the customer pages.
//
// A customer is a party row matched by mobile number, and a booking is a
// planned shipment for that party, so it shows on the company Trips page and
// to truck captains.
//
//   * With Supabase set up (js/supabase-config.js) the customer signs in with
//     their mobile number and a password, and everything goes through the
//     cust_* database functions (supabase/migrations/004_customer_captain.sql),
//     which only ever touch the signed-in customer's own records.
//   * Otherwise everything is kept in this browser (localStorage),
//     in the record set the company and trucker pages share, and the mobile
//     number alone signs in.
//
// Every function here may return a promise: callers await them.
import { db, bookTrip, setTripStatus, tripView, raiseTicket, ticketView } from "./company-store.js";
// import { CONFIGURED, mobileAuth, rpc } from "./supabase-client.js";

const KEY = "globeexpress-customer"; // the signed-in customer's mobile number
const fail = (message) => {
  throw new Error(message);
};

const party = () => {
  const mobile = localStorage.getItem(KEY);
  return mobile ? db.rows("party").find((p) => p.mobile_number === mobile && p.party_type !== "SUPPLIER") ?? null : null;
};
const mine = () => party() || fail("Please add your company details first.");
const defaultAddress = (partyId) => db.rows("party_address").find((a) => a.party_id === partyId && a.is_default) ?? null;

const local = {
  /** Remembers the mobile number as the signed-in customer. No password check in the browser. */
  signIn: (mobile) => localStorage.setItem(KEY, mobile),
  signUp: (mobile) => localStorage.setItem(KEY, mobile),
  signOut: () => localStorage.removeItem(KEY),
  mobile: () => localStorage.getItem(KEY),
  /** The customer's details, or null until they have been filled in. */
  me() {
    const p = party();
    if (!p) return null;
    return { party_id: p.party_id, party_code: p.party_code, party_name: p.party_name, contact_person: p.contact_person, email: p.email, tax_number: p.tax_number, city: defaultAddress(p.party_id)?.city ?? "" };
  },
  /** Creates the customer on first use, or updates their details. */
  saveDetails(f) {
    const mobile = local.mobile() || fail("Please sign in first.");
    const values = { party_name: f.party_name, contact_person: f.contact_person, email: f.email || null, tax_number: f.tax_number || null };
    let p = party();
    if (p) db.update("party", p.party_id, values);
    else {
      const codes = db.rows("party").map((r) => Number(/^C(\d+)$/.exec(r.party_code)?.[1] ?? 0));
      const id = db.insert("party", {
        party_code: `C${String(Math.max(0, ...codes) + 1).padStart(4, "0")}`, party_type: "CUSTOMER", ...values, mobile_number: mobile,
        alt_mobile_number: null, pan_number: null, tax_registration: f.tax_number ? "REGULAR" : "UNREGISTERED", credit_limit: 0, credit_days: 0,
        home_branch_id: db.rows("branch").find((b) => b.is_head_office)?.branch_id ?? null, is_active: true,
      });
      p = db.get("party", id);
    }
    const address = defaultAddress(p.party_id);
    if (address) db.update("party_address", address.address_id, { city: f.city });
    else db.insert("party_address", { party_id: p.party_id, address_type: "BILLING", address_line1: null, address_line2: null, area: null, city: f.city, district: null, state: null, state_code: null, pincode: null, is_default: true });
  },
  /** Books a trip. It appears on the company Trips page as planned, waiting for a truck. */
  book(f) {
    const id = bookTrip({ party_id: mine().party_id, from: f.from, to: f.to, goods: f.goods, weight_kg: Math.round(f.weight_t * 1000), vehicle_type: f.vehicle_type, pickup_date: f.pickup_date, remarks: f.remarks, source: "CUSTOMER" });
    return tripView(db.get("shipment", id));
  },
  /** Every trip for this customer, newest first. */
  bookings() {
    const id = mine().party_id;
    return db.rows("shipment").filter((s) => s.to_party_id === id || s.from_party_id === id).sort((a, b) => b.shipment_id - a.shipment_id).map(tripView);
  },
  /** A booking can be cancelled until loading starts. */
  cancel(tripId) {
    const id = mine().party_id;
    const trip = db.get("shipment", tripId);
    if (!trip || (trip.to_party_id !== id && trip.from_party_id !== id)) fail("Booking not found.");
    if (trip.status !== "PLANNED") fail("This trip has already started. Please call the office to change it.");
    setTripStatus(tripId, "CANCELLED");
  },
  /** Raises a complaint ticket. It appears on the company Complaint tickets page. */
  raiseTicket(f) {
    const p = mine();
    const trip = f.trip_id ? db.get("shipment", Number(f.trip_id)) : null;
    if (f.trip_id && (!trip || (trip.to_party_id !== p.party_id && trip.from_party_id !== p.party_id))) fail("Booking not found.");
    const id = raiseTicket({ raised_from: "CUSTOMER", raised_by_name: p.contact_person || p.party_name, mobile_number: p.mobile_number, party_id: p.party_id, shipment_id: trip?.shipment_id, category: f.category, subject: f.subject, description: f.description });
    return ticketView(db.get("support_ticket", id));
  },
  /** This customer's own tickets, newest first, with the office's reply. */
  tickets() {
    const id = mine().party_id;
    return db.rows("support_ticket").filter((t) => t.raised_from === "CUSTOMER" && t.party_id === id).sort((a, b) => b.ticket_id - a.ticket_id).map(ticketView);
  },
};

// The same calls against Supabase. The database checks every value again.
// API call switched off: the site keeps its data in this browser (localStorage).
// const remote = {
//   signIn: (mobile, password) => mobileAuth.signIn(mobile, password),
//   signUp: (mobile, password) => mobileAuth.signUp(mobile, password),
//   signOut: () => mobileAuth.signOut(),
//   mobile: () => mobileAuth.mobile(),
//   me: () => rpc("cust_me"),
//   saveDetails: (f) => rpc("cust_save_details", { p: f }),
//   book: (f) => rpc("cust_book", { p: { from: f.from, to: f.to, goods: f.goods, weight_kg: Math.round(f.weight_t * 1000), vehicle_type: f.vehicle_type, pickup_date: f.pickup_date, remarks: f.remarks } }),
//   bookings: () => rpc("cust_bookings"),
//   cancel: (tripId) => rpc("cust_cancel", { p_trip: tripId }),
//   raiseTicket: (f) => rpc("cust_raise_ticket", { p: f }),
//   tickets: () => rpc("cust_tickets"),
// };

// export const customer = CONFIGURED ? remote : local;
export const customer = local;
