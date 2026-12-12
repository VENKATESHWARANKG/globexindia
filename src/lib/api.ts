// Data layer for the Customer app.
//
// There is no backend yet, the same as the website's customer portal. Everything
// is kept on this phone (AsyncStorage) and nothing is sent anywhere, so a
// booking stays "Booked, waiting for a truck" until this file is connected to
// the GlobeExpress server, where the trip desk assigns a truck and a rate.
//
// To connect a real backend later, replace the functions on `api` below; the
// screens only ever call these.
import AsyncStorage from '@react-native-async-storage/async-storage';

import { dayOffset, nowLocal } from './format';
import { INDIA } from './india';
import {
  DOC_TYPES, VEHICLE_TYPES,
  type Booking, type BookingInput, type Customer, type CustomerInput, type GoodsDocument, type GoodsDocumentInput, type Invoice, type Place,
} from './types';

const KEY = 'globeexpress-customer';

type State = {
  /** The signed-in customer's mobile number. */
  session: string | null;
  customers: Customer[];
  bookings: Booking[];
  documents: GoodsDocument[];
  /** Filled by the GlobeExpress server once the app is connected; the app never makes one. */
  invoices: Invoice[];
};

const blank = (): State => ({ session: null, customers: [], bookings: [], documents: [], invoices: [] });

let cache: State | null = null;
async function load(): Promise<State> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? { ...blank(), ...(JSON.parse(raw) as Partial<State>) } : blank();
  } catch {
    cache = blank();
  }
  return cache;
}
const save = (state: State) => AsyncStorage.setItem(KEY, JSON.stringify(state));

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const fail = (message: string): never => {
  throw new Error(message);
};

const customerOf = (state: State) => (state.session ? state.customers.find((c) => c.mobile_number === state.session) ?? null : null);
const mine = (state: State) => customerOf(state) ?? fail('Please add your company details first.');

/** Next free number in a list of codes that end in digits, as 4 digits: '0007'. */
const nextNumber = (codes: string[], prefix: string) => {
  const used = codes.filter((c) => c.startsWith(prefix)).map((c) => Number(c.slice(prefix.length)) || 0);
  return String(Math.max(0, ...used) + 1).padStart(4, '0');
};

/** Next trip number, like GE/SH/26-27/0007. The financial year starts in April. */
function nextTripNo(state: State): string {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const prefix = `GE/SH/${String(start).slice(2)}-${String(start + 1).slice(2)}/`;
  return prefix + nextNumber(state.bookings.map((b) => b.trip_no), prefix);
}

/** The signed-in customer's own booking, or an error. */
const myBooking = (state: State, bookingId: string) => {
  const me = mine(state);
  return state.bookings.find((b) => b.id === bookingId && b.customer_id === me.id) ?? fail('Booking not found.');
};
/** Ids of the signed-in customer's bookings. */
const myBookingIds = (state: State) => {
  const me = customerOf(state);
  return new Set(me ? state.bookings.filter((b) => b.customer_id === me.id).map((b) => b.id) : []);
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const samePlace = (a: Place, b: Place) => a.state === b.state && a.district === b.district && same(a.city, b.city) && same(a.line, b.line);
/** Stops a booking whose state or district is not on the list. */
const checkPlace = (p: Place, name: string) => {
  if (!INDIA[p.state]) fail(`Choose the ${name} state.`);
  if (!INDIA[p.state].includes(p.district)) fail(`Choose the ${name} district.`);
};

// One-time code sign-in. Kept in memory only: closing the app cancels it.
export const OTP_LENGTH = 6;
const OTP_TTL_MS = 5 * 60_000;
const OTP_RESEND_MS = 30_000;
const OTP_MAX_TRIES = 5;
type OtpRequest = { mobile: string; code: string; expiresAt: number; resendAt: number; tries: number };
/** What the OTP screen may know about the code request. */
export type PendingOtp = { mobile: string; resendAt: number; demoCode?: string };
let otp: OtpRequest | null = null;
const pendingView = (o: OtpRequest): PendingOtp => ({ mobile: o.mobile, resendAt: o.resendAt, demoCode: o.code });

export const api = {
  /**
   * Starts sign-in: makes a one-time code for this mobile number.
   *
   * DEMO ONLY. There is no backend, so no SMS is sent: the code is made on this
   * phone and handed back as `demoCode` for the OTP screen to show. With a real
   * backend, call its "send OTP" endpoint here and return no `demoCode`.
   */
  async requestOtp(mobile: string): Promise<PendingOtp> {
    const now = Date.now();
    // Asked again too soon for the same number: keep the code already issued.
    if (otp?.mobile === mobile && now < otp.resendAt) return pendingView(otp);
    const code = String(Math.floor(Math.random() * 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
    otp = { mobile, code, expiresAt: now + OTP_TTL_MS, resendAt: now + OTP_RESEND_MS, tries: 0 };
    return pendingView(otp);
  },
  /** The code request waiting to be verified, if any. */
  pendingOtp(): PendingOtp | null {
    return otp ? pendingView(otp) : null;
  },
  /** Checks the typed code and, when it matches, signs the customer in. */
  async verifyOtp(code: string) {
    if (!otp) return fail('Please ask for a new code.');
    if (Date.now() > otp.expiresAt) return fail('This code has expired. Tap "Resend code" for a new one.');
    if (otp.tries >= OTP_MAX_TRIES) return fail('Too many wrong tries. Tap "Resend code" for a new one.');
    if (code !== otp.code) {
      otp.tries += 1;
      return fail('That code is not right. Please check and try again.');
    }
    const state = await load();
    state.session = otp.mobile;
    await save(state);
    otp = null;
  },
  async mobile() {
    return (await load()).session;
  },
  async signOut() {
    const state = await load();
    state.session = null;
    await save(state);
  },

  // ---- Company details
  /** The customer's details, or null until they have been filled in. */
  async me(): Promise<Customer | null> {
    return customerOf(await load());
  },
  /** Creates the customer on first use, or updates their details. */
  async saveDetails(f: CustomerInput) {
    const state = await load();
    const mobile = state.session ?? fail('Please sign in first.');
    const values = { party_name: f.party_name, contact_person: f.contact_person, city: f.city, email: f.email || null, tax_number: f.tax_number || null };
    const existing = customerOf(state);
    if (existing) Object.assign(existing, values);
    else state.customers.push({ id: uid(), party_code: `C${nextNumber(state.customers.map((c) => c.party_code), 'C')}`, mobile_number: mobile, ...values });
    await save(state);
  },

  // ---- Bookings
  /** Books a trip. It waits as "Booked" for the trip desk to assign a truck and confirm the rate. */
  async book(f: BookingInput): Promise<Booking> {
    const state = await load();
    const me = mine(state);
    checkPlace(f.from, 'pickup');
    checkPlace(f.to, 'delivery');
    if (samePlace(f.from, f.to)) fail('The pickup and delivery addresses are the same.');
    if (!(f.weight_t >= 0.1 && f.weight_t <= 1000)) fail('Enter the weight in tonnes, from 0.1 to 1000.');
    if (f.vehicle_type && !VEHICLE_TYPES[f.vehicle_type]) fail('Choose a truck from the list.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.pickup_date) || f.pickup_date < dayOffset(0)) fail('The pickup date cannot be in the past.');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.pickup_time)) fail('Enter the pickup time.');
    if (`${f.pickup_date}T${f.pickup_time}` < nowLocal()) fail('The pickup time has already passed.');
    const booking: Booking = {
      id: uid(), customer_id: me.id, trip_no: nextTripNo(state), date: f.pickup_date, pickup_time: f.pickup_time, status: 'PLANNED',
      booked_at: nowLocal(), cancelled_at: null,
      from: f.from.city, from_line: f.from.line, from_district: f.from.district, from_state: f.from.state,
      to: f.to.city, to_line: f.to.line, to_district: f.to.district, to_state: f.to.state,
      goods: f.goods, weight_t: f.weight_t, truck_needed: f.vehicle_type, remarks: f.remarks || null,
      freight: 0, vehicle_number: null, transporter_name: null, driver_name: null, delivered_at: null,
    };
    state.bookings.push(booking);
    await save(state);
    return booking;
  },
  /** Every trip for this customer, newest first. */
  async bookings(): Promise<Booking[]> {
    const state = await load();
    const me = customerOf(state);
    // Bookings saved by an earlier version of the app have no time, state or district.
    return me ? state.bookings.filter((b) => b.customer_id === me.id).map((b) => ({ ...b, pickup_time: b.pickup_time ?? null, booked_at: b.booked_at ?? null, cancelled_at: b.cancelled_at ?? null,
      from_district: b.from_district ?? null, from_state: b.from_state ?? null, to_district: b.to_district ?? null, to_state: b.to_state ?? null,
    })).reverse() : [];
  },
  /** A booking can be cancelled until loading starts. */
  async cancel(bookingId: string) {
    const state = await load();
    const booking = myBooking(state, bookingId);
    if (booking.status !== 'PLANNED') fail('This trip has already started. Please call the office to change it.');
    booking.status = 'CANCELLED';
    booking.cancelled_at = nowLocal();
    await save(state);
  },

  // ---- Goods documents (details only: no file is uploaded anywhere yet)
  /** Every goods document on this customer's trips, newest first. */
  async documents(): Promise<GoodsDocument[]> {
    const state = await load();
    const ids = myBookingIds(state);
    return state.documents.filter((d) => ids.has(d.booking_id)).reverse();
  },
  async addDocument(d: GoodsDocumentInput) {
    const state = await load();
    myBooking(state, d.booking_id);
    if (!DOC_TYPES[d.doc_type]) fail('Choose the document.');
    if (state.documents.some((x) => x.booking_id === d.booking_id && x.doc_type === d.doc_type && same(x.doc_number, d.doc_number)))
      fail('This document is already saved for this trip.');
    state.documents.push({ id: `D-${uid()}`, ...d });
    await save(state);
  },
  async deleteDocument(id: string) {
    const state = await load();
    const ids = myBookingIds(state);
    state.documents = state.documents.filter((d) => d.id !== id || !ids.has(d.booking_id));
    await save(state);
  },

  // ---- Invoices
  /** Freight invoices for this customer's trips, newest first. Empty until the app is connected to the server. */
  async invoices(): Promise<Invoice[]> {
    const state = await load();
    const ids = myBookingIds(state);
    return state.invoices.filter((i) => ids.has(i.booking_id)).reverse();
  },
};
