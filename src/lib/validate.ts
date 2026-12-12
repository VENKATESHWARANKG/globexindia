// Field checks, the same rules as the website's customer forms.
import { dayOffset, toIsoDate } from './format';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The 10 digits of what was typed, accepting a pasted +91 or leading 0. */
export function digitsOf(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

/** Error message for a 10-digit Indian mobile number, or ''. */
export function mobileError(digits: string): string {
  if (!digits) return 'Enter your mobile number.';
  if (digits.length !== 10) return 'Enter all 10 digits of your mobile number.';
  if (!/^[6-9]/.test(digits)) return 'Indian mobile numbers start with 6, 7, 8 or 9.';
  if (/^(\d)\1{9}$/.test(digits)) return 'Enter a real mobile number.';
  return '';
}

// Each rule gets the trimmed value and returns an error message or ''.
const RULES = {
  party_name: (v: string) => (v.length < 2 ? 'Enter your company name.' : ''),
  contact_person: (v: string) => (v.length < 2 ? 'Enter the name of the contact person.' : ''),
  city: (v: string) => (v.length < 2 ? 'Enter your city.' : ''),
  email: (v: string) => (v && !EMAIL.test(v) ? 'Enter a valid email address, or leave it blank.' : ''),
  tax_number: (v: string) => (v && !GSTIN.test(v.toUpperCase().replace(/\s/g, '')) ? 'Enter a valid 15-character GSTIN, or leave it blank.' : ''),
  from_state: (v: string) => (v ? '' : 'Choose the pickup state.'),
  from_district: (v: string) => (v ? '' : 'Choose the pickup district.'),
  to_state: (v: string) => (v ? '' : 'Choose the delivery state.'),
  to_district: (v: string) => (v ? '' : 'Choose the delivery district.'),
  from_city: (v: string) => (v.length < 2 ? 'Enter the pickup city or town.' : ''),
  from_line: (v: string) => (v.length < 3 ? 'Enter the pickup address.' : ''),
  to_city: (v: string) => (v.length < 2 ? 'Enter the delivery city or town.' : ''),
  to_line: (v: string) => (v.length < 3 ? 'Enter the delivery address.' : ''),
  goods: (v: string) => (v.length < 2 ? 'Enter the goods to move.' : ''),
  weight_t: (v: string) => (!(Number(v) >= 0.1 && Number(v) <= 1000) ? 'Enter the weight in tonnes, from 0.1 to 1000.' : ''),
  pickup_date: (v: string) => {
    const iso = toIsoDate(v);
    return !iso ? 'Enter the date as DD/MM/YYYY.' : iso < dayOffset(0) ? 'The pickup date cannot be in the past.' : '';
  },
  pickup_time: (v: string) => (/^(0?[1-9]|1[0-2]):[0-5]\d$/.test(v) ? '' : 'Enter the time as HH:MM, for example 10:30.'),
  doc_trip: (v: string) => (v ? '' : 'Choose the trip.'),
  doc_type: (v: string) => (v ? '' : 'Choose the document.'),
  doc_number: (v: string) => (v.length < 3 ? 'Enter the document number.' : ''),
  doc_date: (v: string) => {
    const iso = toIsoDate(v);
    return !iso ? 'Enter the date as DD/MM/YYYY.' : iso > dayOffset(0) ? 'The date cannot be in the future.' : '';
  },
};
export type RuleName = keyof typeof RULES;
export type Errors = Partial<Record<RuleName, string>>;

/** Checks the named fields and returns the messages for the ones that fail. */
export function check(values: Partial<Record<RuleName, string>>, names: readonly RuleName[]): Errors {
  const errors: Errors = {};
  for (const name of names) {
    const message = RULES[name]((values[name] ?? '').trim());
    if (message) errors[name] = message;
  }
  return errors;
}

export const hasErrors = (errors: Errors) => Object.keys(errors).length > 0;
