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
