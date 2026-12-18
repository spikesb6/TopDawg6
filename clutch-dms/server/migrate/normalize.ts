/** Turns a parsed table plus its column mapping into typed records, with plain-language issues. */
import { parseAmount, parseDate } from '../../shared/money.ts';
import { profileFor, type Dataset, type Mapping } from './profiles.ts';
import type { Table } from './parse.ts';

export type Level = 'error' | 'warning' | 'info';
export interface Issue { level: Level; line?: number; message: string }

export type AccountType = 'asset' | 'liability' | 'equity' | 'sale' | 'cogs' | 'expense';
export const ACCOUNT_TYPES: AccountType[] = ['asset', 'liability', 'equity', 'sale', 'cogs', 'expense'];

export interface CoaRec { line: number; account: string; description: string; type: AccountType | null; typeGuessed: boolean; department: string; scheduled: boolean }
export interface TbRec { line: number; account: string; description: string; amount: number }
export interface SchedRec { line: number; account: string; control: string; date: string | null; reference: string; description: string; amount: number }
export interface GlRec { line: number; date: string; account: string; journal: string; reference: string; control: string; description: string; amount: number }
export interface VendorRec { line: number; number: string; name: string; address: string; city: string; state: string; zip: string; phone: string; terms: string; taxId: string; is1099: boolean }
export interface CustomerRec { line: number; number: string; name: string; address: string; city: string; state: string; zip: string; phone: string; email: string }

export interface Normalized<T> { records: T[]; issues: Issue[] }

export function readType(raw: string): AccountType | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^(a|asset|assets|ast)$/.test(s) || s.includes('asset')) return 'asset';
  if (/^(l|liab|liability|liabilities)$/.test(s) || s.includes('liab')) return 'liability';
  if (/^(c|q|n|cap|capital|equity|nw|net worth)$/.test(s) || /equity|capital|net worth|retained/.test(s)) return 'equity';
  if (/^(s|i|sale|sales|income|revenue|rev|inc)$/.test(s) || /sale|income|revenue/.test(s)) return 'sale';
  if (/^(k|cos|cogs|cost|cost of sale|cost of sales)$/.test(s) || /cost/.test(s)) return 'cogs';
  if (/^(e|x|exp|expense|expenses)$/.test(s) || /exp/.test(s)) return 'expense';
  return null;
}

/** Common dealer chart layout when a chart has no type column. Always flagged for review. */
export function guessTypeFromNumber(account: string): AccountType | null {
  const d = account.replace(/\D/g, '');
  if (!d) return null;
  const first = d[0];
  if (d.length <= 3) {
    // Many manufacturer charts: 2xx assets, 3xx liabilities/equity, 4xx sales, 6xx cost, 0xx/1xx expense.
    if (first === '2') return 'asset';
    if (first === '3') return Number(d) >= 370 ? 'equity' : 'liability';
    if (first === '4') return 'sale';
    if (first === '6') return 'cogs';
    if (first === '0' || first === '1') return 'expense';
    return null;
  }
  return ({ '1': 'asset', '2': 'liability', '3': 'equity', '4': 'sale', '5': 'cogs', '6': 'expense', '7': 'expense', '8': 'expense' } as Record<string, AccountType>)[first] ?? null;
}

const DEPT_ALIASES: [RegExp, string][] = [
  [/^(n|nv|new|new veh|new vehicles?|new cars?)$/, 'New'],
  [/^(u|uv|used|used veh|used vehicles?|used cars?)$/, 'Used'],
  [/^(f&i|fi|f and i|finance|f & i|bdc f&i)$/, 'F&I'],
  [/^(s|svc|serv|service|shop)$/, 'Service'],
  [/^(p|pts|parts|parts & acc|parts and accessories)$/, 'Parts'],
  [/^(b|bs|body|body shop|bodyshop|collision)$/, 'Body Shop'],
  [/^(a|adm|admin|administration|general|g&a|ga|office)$/, 'Admin'],
];

/** Maps legacy department codes ("SVC", "ADMIN", "NEW") onto the standard departments; keeps anything else, tidied. */
export function readDepartment(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return '';
  for (const [re, name] of DEPT_ALIASES) if (re.test(s)) return name;
  return raw.trim().replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
}

export function readFlag(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  return !!s && !['n', 'no', '0', 'false', 'f', 'none', '-', '00'].includes(s);
}

/** Legacy account numbers sometimes come zero-padded or with trailing ".00"; keep the meaningful part. */
export function cleanAccount(raw: string): string {
  return raw.trim().replace(/\.0+$/, '').replace(/\s+/g, '');
}

function getter(table: Table, mapping: Mapping) {
  return (row: string[], key: string) => {
    const col = mapping[key];
    return col == null ? '' : (row[col] ?? '').trim();
  };
}

function amountOf(get: (r: string[], k: string) => string, row: string[], mapping: Mapping, line: number, issues: Issue[]): number | null {
  if (mapping.amount != null) {
    const v = parseAmount(get(row, 'amount'));
    if (v === undefined) { issues.push({ level: 'error', line, message: `"${get(row, 'amount')}" is not an amount.` }); return null; }
    return v ?? 0;
  }
  const d = parseAmount(get(row, 'debit'));
  const c = parseAmount(get(row, 'credit'));
  if (d === undefined) { issues.push({ level: 'error', line, message: `Debit "${get(row, 'debit')}" is not an amount.` }); return null; }
  if (c === undefined) { issues.push({ level: 'error', line, message: `Credit "${get(row, 'credit')}" is not an amount.` }); return null; }
  return (d ?? 0) - Math.abs(c ?? 0);
}

export function missingFieldIssues(dataset: Dataset, mapping: Mapping): Issue[] {
  const p = profileFor(dataset);
  const issues: Issue[] = [];
  for (const f of p.fields) {
    if (f.required && mapping[f.key] == null) issues.push({ level: 'error', message: `Pick the column that holds ${f.label}.` });
  }
  if (p.amountMode && mapping.amount == null && (mapping.debit == null || mapping.credit == null)) {
    issues.push({ level: 'error', message: 'Pick the amount column, or both the Debit and Credit columns.' });
  }
  return issues;
}

export function normalize(dataset: Dataset, table: Table, mapping: Mapping): Normalized<unknown> {
  const issues = missingFieldIssues(dataset, mapping);
  if (issues.some((i) => i.level === 'error')) return { records: [], issues };
  const get = getter(table, mapping);
  const p = profileFor(dataset);
  const carry: Record<string, string> = {};
  const records: unknown[] = [];

  table.rows.forEach((row, i) => {
    const line = table.lines[i];
    const v = (key: string) => {
      let s = get(row, key);
      const f = p.fields.find((x) => x.key === key);
      if (f?.carryDown) { if (s) carry[key] = s; else s = carry[key] ?? ''; }
      return s;
    };
    switch (dataset) {
      case 'coa': {
        const account = cleanAccount(v('account'));
        if (!account) { issues.push({ level: 'warning', line, message: 'Row has no account number; skipped.' }); return; }
        let type = readType(v('type'));
        let typeGuessed = false;
        if (!type) { type = guessTypeFromNumber(account); typeGuessed = true; }
        records.push({ line, account, description: v('description'), type, typeGuessed, department: readDepartment(v('department')), scheduled: readFlag(v('scheduled')) } satisfies CoaRec);
        return;
      }
      case 'tb': {
        const account = cleanAccount(v('account'));
        if (!account) { issues.push({ level: 'warning', line, message: 'Row has no account number; skipped.' }); return; }
        const amount = amountOf(get, row, mapping, line, issues);
        if (amount == null) return;
        records.push({ line, account, description: v('description'), amount } satisfies TbRec);
        return;
      }
      case 'schedule': {
        const account = cleanAccount(v('account'));
        const control = v('control');
        if (!account) { issues.push({ level: 'error', line, message: 'Row has no account number.' }); return; }
        const amount = amountOf(get, row, mapping, line, issues);
        if (amount == null) return;
        const date = parseDate(v('date'));
        if (date === undefined) issues.push({ level: 'warning', line, message: `"${v('date')}" is not a date; aging for this item will be blank.` });
        records.push({ line, account, control: control || '', date: date ?? null, reference: v('reference'), description: v('description'), amount } satisfies SchedRec);
        if (!control) issues.push({ level: 'warning', line, message: `Account ${account} item has no control number; it will post with a blank control.` });
        return;
      }
      case 'gl': {
        const account = cleanAccount(v('account'));
        const date = parseDate(v('date'));
        if (!date) { issues.push({ level: 'error', line, message: `"${v('date')}" is not a date.` }); return; }
        if (!account) { issues.push({ level: 'error', line, message: 'Row has no account number.' }); return; }
        const amount = amountOf(get, row, mapping, line, issues);
        if (amount == null) return;
        records.push({ line, date, account, journal: v('journal'), reference: v('reference'), control: v('control'), description: v('description'), amount } satisfies GlRec);
        return;
      }
      case 'vendors': {
        const number = v('number');
        if (!number) { issues.push({ level: 'warning', line, message: 'Vendor row has no vendor number; skipped.' }); return; }
        records.push({ line, number, name: v('name'), address: v('address'), city: v('city'), state: v('state'), zip: v('zip'), phone: v('phone'), terms: v('terms'), taxId: v('taxId'), is1099: readFlag(v('is1099')) } satisfies VendorRec);
        return;
      }
      case 'customers': {
        const number = v('number');
        if (!number) { issues.push({ level: 'warning', line, message: 'Customer row has no customer number; skipped.' }); return; }
        records.push({ line, number, name: v('name'), address: v('address'), city: v('city'), state: v('state'), zip: v('zip'), phone: v('phone'), email: v('email') } satisfies CustomerRec);
        return;
      }
    }
  });

  // Duplicates that would silently double a balance.
  if (dataset === 'coa' || dataset === 'tb') {
    const seen = new Map<string, number>();
    for (const r of records as { account: string; line: number }[]) {
      if (seen.has(r.account)) issues.push({ level: dataset === 'tb' ? 'warning' : 'error', line: r.line, message: `Account ${r.account} appears more than once (first on line ${seen.get(r.account)}).${dataset === 'tb' ? ' Both balances will be added together.' : ''}` });
      else seen.set(r.account, r.line);
    }
  }
  if (dataset === 'vendors' || dataset === 'customers') {
    const seen = new Set<string>();
    for (const r of records as { number: string; line: number }[]) {
      if (seen.has(r.number)) issues.push({ level: 'warning', line: r.line, message: `Number ${r.number} appears more than once; only the first is kept.` });
      seen.add(r.number);
    }
  }
  return { records, issues };
}
