const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number) => String(n).padStart(2, '0');

/** Today plus `days`, as a local YYYY-MM-DD date. */
export function dayOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** '2026-12-05' or '2026-12-05T10:30' -> '05 Dec 2026'. */
export function day(value: string | null | undefined): string {
  const m = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '-';
}

/** Indian digit grouping: 1234567 -> '12,34,567'. */
export function num(value: number): string {
  const [whole, fraction] = String(Math.abs(Math.round(value * 100) / 100)).split('.');
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (value < 0 ? '-' : '') + (rest ? `${rest},${last3}` : last3) + (fraction ? `.${fraction}` : '');
}

export const rupees = (value: number) => `₹${num(Math.round(value))}`;

export const formatMobile = (m: string) => `+91 ${m.slice(0, 5)} ${m.slice(5)}`;

/** Adds the slashes while a date is typed: '05122026' -> '05/12/2026'. */
export function typeDate(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}

/** 'DD/MM/YYYY' -> 'YYYY-MM-DD', or '' when it is not a real date. */
export function toIsoDate(text: string): string {
  const m = text.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return '';
  const [dd, mm, yyyy] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(yyyy, mm - 1, dd);
  if (d.getFullYear() !== yyyy || d.getMonth() !== mm - 1 || d.getDate() !== dd) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY'. */
export const fromIsoDate = (iso: string) => iso.split('-').reverse().join('/');

/** Now, as a local 'YYYY-MM-DDTHH:mm'. */
export function nowLocal(): string {
  const d = new Date();
  return `${dayOffset(0)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Adds the colon while a time is typed: '1030' -> '10:30', '930' -> '9:30'. */
export function typeTime(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, -2)}:${d.slice(-2)}` : d;
}

export type Half = 'AM' | 'PM';

/** '9:30' and 'PM' -> '21:30', or '' when it is not a 12-hour time. */
export function toTime24(text: string, half: Half): string {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return '';
  return `${pad((Number(m[1]) % 12) + (half === 'PM' ? 12 : 0))}:${m[2]}`;
}

/** '21:30' or '2026-12-05T21:30' -> '9:30 PM'. */
export function time12(value: string | null | undefined): string {
  const m = value?.match(/(\d{2}):(\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

/** '2026-12-05T10:30' -> '05 Dec 2026, 10:30 AM'. A date alone stays a date. */
export const dayTime = (value: string | null | undefined) => [day(value), time12(value)].filter(Boolean).join(', ');
