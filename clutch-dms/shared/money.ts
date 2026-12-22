/** Money is always integer cents, debit positive. */

export function formatCents(cents: number, opts: { blankZero?: boolean; sign?: boolean } = {}): string {
  if (opts.blankZero && cents === 0) return '';
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const s = `${dollars}.${String(abs % 100).padStart(2, '0')}`;
  if (!neg) return opts.sign && cents > 0 ? `+${s}` : s;
  return `-${s}`;
}

/** Largest single amount accepted ($10 billion). Keeps every total well inside exact integer range. */
export const MAX_CENTS = 1_000_000_000_000;

/** Splits a signed amount into debit / credit columns. */
export function drCr(cents: number): { debit: number; credit: number } {
  return cents >= 0 ? { debit: cents, credit: 0 } : { debit: 0, credit: -cents };
}

/**
 * Parses an amount the way legacy dealer reports print them, without floating point.
 * Accepts 1234.56, 1,234.56, -1,234.56, 1,234.56-, (1,234.56), $1,234.56, 1,234.56CR, 1,234.56 DR.
 * Commas must be thousands separators: "12,34" is refused rather than read as 1,234.
 * Returns null for blank text and undefined for text that is not an amount (or is over MAX_CENTS).
 */
export function parseAmount(raw: string | undefined | null): number | null | undefined {
  if (raw == null) return null;
  let s = String(raw).trim().toUpperCase();
  if (s === '' || s === '-') return null;
  let neg = false;
  if (s.endsWith('CR')) { neg = true; s = s.slice(0, -2).trim(); }
  else if (s.endsWith('DR')) { s = s.slice(0, -2).trim(); }
  if (s.startsWith('(') && s.endsWith(')')) { neg = !neg; s = s.slice(1, -1).trim(); }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1).trim(); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1).trim(); }
  if (s.startsWith('+')) s = s.slice(1).trim();
  s = s.replace(/^\$/, '').trim();
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (s.includes(',')) {
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) return undefined;
    s = s.replace(/,/g, '');
  }
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return undefined;
  const [whole, frac = ''] = s.split('.');
  if (frac.length > 2 && /[1-9]/.test(frac.slice(2))) {
    // More than two meaningful decimals: round half away from zero.
    const cents = Number(whole || '0') * 100 + Number(frac.slice(0, 2).padEnd(2, '0'));
    const up = Number(frac[2]) >= 5 ? 1 : 0;
    const v = cents + up;
    if (v > MAX_CENTS) return undefined;
    return neg && v !== 0 ? -v : v;
  }
  const cents = Number(whole || '0') * 100 + Number(frac.slice(0, 2).padEnd(2, '0'));
  if (cents > MAX_CENTS) return undefined;
  return neg && cents !== 0 ? -cents : cents;
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

function year4(y: string): number {
  const n = Number(y);
  if (y.length === 4) return n;
  return n < 70 ? 2000 + n : 1900 + n;
}

function iso(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return undefined;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Parses MM/DD/YY, MM/DD/YYYY, M-D-YY, YYYY-MM-DD, MMDDYY, MMDDYYYY, DD-MON-YY, DD-MON-YYYY.
 * Returns ISO yyyy-mm-dd, null for blank, undefined for unreadable.
 */
export function parseDate(raw: string | undefined | null): string | null | undefined {
  if (raw == null) return null;
  const s = String(raw).trim().toUpperCase();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})$/);
  if (m) return iso(year4(m[3]), Number(m[1]), Number(m[2]));
  m = s.match(/^(\d{1,2})[-\s]?([A-Z]{3})[-\s]?(\d{2}|\d{4})$/);
  if (m && MONTHS[m[2]]) return iso(year4(m[3]), MONTHS[m[2]], Number(m[1]));
  m = s.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
  if (m) return iso(year4(m[3]), Number(m[1]), Number(m[2]));
  return undefined;
}

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function periodOf(date: string): string {
  return date.slice(0, 7);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
