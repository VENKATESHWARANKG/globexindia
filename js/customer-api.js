// Data layer for the customer pages.
//
// There is no backend yet. A customer is a party row in the shared record set
// (the same one the company and trucker portals use), matched by mobile number,
// and a booking is a planned shipment for that party. Everything is kept for
// this browser session only and nothing is sent anywhere.
import { db, bookTrip, setTripStatus, tripView } from "./company-store.js";

const KEY = "globeexpress-customer"; // the signed-in customer's mobile number
const fail = (message) => {
  throw new Error(message);
};

const party = () => {
  const mobile = sessionStorage.getItem(KEY);
  return mobile ? db.rows("party").find((p) => p.mobile_number === mobile && p.party_type !== "SUPPLIER") ?? null : null;
};
const mine = () => party() || fail("Please add your company details first.");
const defaultAddress = (partyId) => db.rows("party_address").find((a) => a.party_id === partyId && a.is_default) ?? null;

export const customer = {
  /** Remembers the mobile number as the signed-in customer. No OTP check yet. */
  signIn: (mobile) => sessionStorage.setItem(KEY, mobile),
  signOut: () => sessionStorage.removeItem(KEY),
  mobile: () => sessionStorage.getItem(KEY),
  /** The customer's details, or null until they have been filled in. */
  me() {
    const p = party();
    if (!p) return null;
    return { party_id: p.party_id, party_code: p.party_code, party_name: p.party_name, contact_person: p.contact_person, email: p.email, tax_number: p.tax_number, city: defaultAddress(p.party_id)?.city ?? "" };
  },
  /** Creates the customer on first use, or updates their details. */
  saveDetails(f) {
    const mobile = customer.mobile() || fail("Please sign in first.");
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
};
