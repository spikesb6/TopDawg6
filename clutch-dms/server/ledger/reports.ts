/** Reports the office runs every day and at month end. */
import { all, one, type DB } from '../db.ts';
import { daysBetween } from '../../shared/money.ts';
import { AppError, accountByNumber, type Account } from './ledger.ts';
import type { AccountType } from '../migrate/normalize.ts';

export interface TbRow { id: number; number: string; name: string; type: AccountType; department: string; scheduled: number; balance: number }

export function trialBalance(db: DB, storeId: number, asOf: string, opts: { includeZero?: boolean } = {}): { rows: TbRow[]; debits: number; credits: number } {
  const rows = all<TbRow>(db, `
    SELECT a.id, a.number, a.name, a.type, a.department, a.scheduled,
      COALESCE((SELECT SUM(l.amount) FROM entry_lines l JOIN entries e ON e.id = l.entry_id
                WHERE l.account_id = a.id AND e.date <= ?), 0) AS balance
    FROM accounts a WHERE a.store_id = ? ORDER BY a.number`, asOf, storeId)
    .filter((r) => opts.includeZero || r.balance !== 0);
  let debits = 0, credits = 0;
  for (const r of rows) { if (r.balance > 0) debits += r.balance; else credits -= r.balance; }
  return { rows, debits, credits };
}

export function balanceAsOf(db: DB, accountId: number, date: string, inclusive: boolean): number {
  const r = one<{ b: number }>(db, `SELECT COALESCE(SUM(l.amount),0) AS b FROM entry_lines l JOIN entries e ON e.id = l.entry_id
    WHERE l.account_id = ? AND e.date ${inclusive ? '<=' : '<'} ?`, accountId, date);
  return r?.b ?? 0;
}

export const HISTORY_ON_SCREEN = 2000;

export function glInquiry(db: DB, storeId: number, number: string, from: string, to: string, control?: string, opts: { allHistory?: boolean } = {}) {
  const account = accountByNumber(db, storeId, number);
  if (!account) throw new AppError(`Account ${number} does not exist.`, 404);
  const ctl = control?.trim().toUpperCase();
  const begin = ctl
    ? one<{ b: number }>(db, `SELECT COALESCE(SUM(l.amount),0) AS b FROM entry_lines l JOIN entries e ON e.id = l.entry_id WHERE l.account_id = ? AND e.date < ? AND l.control = ?`, account.id, from, ctl)!.b
    : balanceAsOf(db, account.id, from, false);
  const lines = all<{ entry_id: number; date: string; journal: string; reference: string; description: string; control: string; memo: string; amount: number; source: string }>(db, `
    SELECT e.id AS entry_id, e.date, j.code AS journal, e.reference, e.description, l.control, l.memo, l.amount, e.source
    FROM entry_lines l JOIN entries e ON e.id = l.entry_id JOIN journals j ON j.id = e.journal_id
    WHERE l.account_id = ? AND e.date >= ? AND e.date <= ? ${ctl ? 'AND l.control = ?' : ''}
    ORDER BY e.date, e.id, l.id`, ...([account.id, from, to, ...(ctl ? [ctl] : [])] as (string | number)[]));
  let running = begin;
  const withRunning = lines.map((l) => ({ ...l, balance: (running += l.amount) }));
  const where = `store_id = ? AND account_number = ? AND date >= ? AND date <= ? ${ctl ? 'AND control = ?' : ''}`;
  const params = [storeId, number, from, to, ...(ctl ? [ctl] : [])] as (string | number)[];
  const historyTotal = one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM legacy_history WHERE ${where}`, ...params)!.n;
  // The screen gets the most recent lines (and says so); exports ask for all of them.
  const history = all<{ date: string; journal: string; reference: string; control: string; description: string; amount: number; legacy_account: string }>(db, `
    SELECT date, journal, reference, control, description, amount, legacy_account FROM legacy_history
    WHERE ${where} ORDER BY date DESC, id DESC LIMIT ?`, ...params, opts.allHistory ? -1 : HISTORY_ON_SCREEN).reverse();
  return { account, from, to, control: ctl ?? '', beginning: begin, ending: running, lines: withRunning, history, historyTotal };
}

export interface ScheduleItem { control: string; balance: number; oldest: string; latest: string; days: number; lines: number; memo: string }

/**
 * Balances by control number for one scheduled account. Aging is first-in, first-out: payments clear the
 * oldest charges first, so a vendor with steady activity ages by its oldest unpaid bill, not its first-ever line.
 */
export function schedule(db: DB, storeId: number, number: string, asOf: string, opts: { includeZero?: boolean } = {}) {
  const account = accountByNumber(db, storeId, number);
  if (!account) throw new AppError(`Account ${number} does not exist.`, 404);
  const raw = all<{ control: string; date: string; amount: number; memo: string; description: string }>(db, `
    SELECT l.control, COALESCE(l.item_date, e.date) AS date, l.amount, l.memo, e.description FROM entry_lines l JOIN entries e ON e.id = l.entry_id
    WHERE l.account_id = ? AND e.date <= ? ORDER BY l.control, COALESCE(l.item_date, e.date), e.id, l.id`, account.id, asOf);
  const groups = new Map<string, typeof raw>();
  for (const r of raw) { const g = groups.get(r.control); if (g) g.push(r); else groups.set(r.control, [r]); }
  const items: ScheduleItem[] = [];
  for (const [control, lines] of groups) {
    const balance = lines.reduce((s, l) => s + l.amount, 0);
    if (!opts.includeZero && balance === 0) continue;
    // FIFO: walk the charges (same sign as the balance) and let offsets consume the oldest first.
    const sign = Math.sign(balance) || 1;
    let offsets = lines.filter((l) => Math.sign(l.amount) === -sign).reduce((s, l) => s + Math.abs(l.amount), 0);
    let openSince = lines[lines.length - 1].date;
    for (const l of lines) {
      if (Math.sign(l.amount) !== sign) continue;
      if (offsets >= Math.abs(l.amount)) { offsets -= Math.abs(l.amount); continue; }
      openSince = l.date;
      break;
    }
    const first = lines.find((l) => l.memo) ?? lines[0];
    items.push({
      control, balance, oldest: openSince, latest: lines[lines.length - 1].date, lines: lines.length,
      memo: first.memo || first.description, days: Math.max(0, daysBetween(openSince, asOf)),
    });
  }
  const buckets = { current: 0, d31: 0, d61: 0, d91: 0 };
  for (const i of items) {
    if (i.days <= 30) buckets.current += i.balance;
    else if (i.days <= 60) buckets.d31 += i.balance;
    else if (i.days <= 90) buckets.d61 += i.balance;
    else buckets.d91 += i.balance;
  }
  const total = items.reduce((s, i) => s + i.balance, 0);
  const gl = balanceAsOf(db, account.id, asOf, true);
  return { account, asOf, items, total, gl, outOfBalance: gl - total, buckets };
}

export function scheduleList(db: DB, storeId: number, asOf: string) {
  const accts = all<Account>(db, 'SELECT id, number, name, type, department, scheduled, active FROM accounts WHERE store_id = ? AND scheduled = 1 ORDER BY number', storeId);
  return accts.map((a) => {
    const s = schedule(db, storeId, a.number, asOf);
    const over60 = s.items.filter((i) => i.days > 60).length;
    const unreconciled = s.items.find((i) => i.control === 'UNRECONCILED')?.balance ?? 0;
    return { number: a.number, name: a.name, department: a.department, balance: s.gl, items: s.items.length, over60, unreconciled };
  });
}

export interface StatementLine { number: string; name: string; amount: number }
export interface DeptBlock { department: string; sales: StatementLine[]; cogs: StatementLine[]; expenses: StatementLine[]; totalSales: number; totalCogs: number; gross: number; totalExpenses: number; net: number }

/** Departmental income statement for a date range plus a balance sheet as of the end date. Sales shown positive. */
export function financialStatement(db: DB, storeId: number, from: string, to: string) {
  const rows = all<{ number: string; name: string; type: AccountType; department: string; amount: number }>(db, `
    SELECT a.number, a.name, a.type, a.department, COALESCE(SUM(l.amount),0) AS amount
    FROM accounts a JOIN entry_lines l ON l.account_id = a.id JOIN entries e ON e.id = l.entry_id
    WHERE a.store_id = ? AND a.type IN ('sale','cogs','expense') AND e.date >= ? AND e.date <= ? AND e.source != 'conversion'
    GROUP BY a.id HAVING amount != 0 ORDER BY a.number`, storeId, from, to);
  const order = ['New', 'Used', 'F&I', 'Service', 'Parts', 'Body Shop', 'Admin', ''];
  const depts = new Map<string, DeptBlock>();
  for (const r of rows) {
    const d = r.department || '';
    if (!depts.has(d)) depts.set(d, { department: d || 'Unassigned', sales: [], cogs: [], expenses: [], totalSales: 0, totalCogs: 0, gross: 0, totalExpenses: 0, net: 0 });
    const b = depts.get(d)!;
    if (r.type === 'sale') { b.sales.push({ number: r.number, name: r.name, amount: -r.amount }); b.totalSales += -r.amount; }
    if (r.type === 'cogs') { b.cogs.push({ number: r.number, name: r.name, amount: r.amount }); b.totalCogs += r.amount; }
    if (r.type === 'expense') { b.expenses.push({ number: r.number, name: r.name, amount: r.amount }); b.totalExpenses += r.amount; }
  }
  const blocks = [...depts.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([, b]) => {
    b.gross = b.totalSales - b.totalCogs;
    b.net = b.gross - b.totalExpenses;
    return b;
  });
  const totals = blocks.reduce((t, b) => ({ sales: t.sales + b.totalSales, gross: t.gross + b.gross, expenses: t.expenses + b.totalExpenses, net: t.net + b.net }), { sales: 0, gross: 0, expenses: 0, net: 0 });

  const bs = all<{ type: AccountType; amount: number }>(db, `
    SELECT a.type, COALESCE(SUM(l.amount),0) AS amount FROM accounts a JOIN entry_lines l ON l.account_id = a.id JOIN entries e ON e.id = l.entry_id
    WHERE a.store_id = ? AND e.date <= ? GROUP BY a.type`, storeId, to);
  const by = (t: AccountType) => bs.find((x) => x.type === t)?.amount ?? 0;
  const earningsToDate = -(by('sale') + by('cogs') + by('expense'));
  const balanceSheet = {
    assets: by('asset'),
    liabilities: -by('liability'),
    equity: -by('equity'),
    earnings: earningsToDate,
  };
  return { from, to, blocks, totals, balanceSheet };
}

export function dashboard(db: DB, storeId: number, asOf: string) {
  const tb = trialBalance(db, storeId, asOf);
  const monthStart = asOf.slice(0, 8) + '01';
  const fs = financialStatement(db, storeId, monthStart, asOf);
  const scheds = scheduleList(db, storeId, asOf);
  const counts = one<{ entries: number; accounts: number; history: number; vendors: number; customers: number }>(db, `SELECT
    (SELECT COUNT(*) FROM entries WHERE store_id = ?1) AS entries,
    (SELECT COUNT(*) FROM accounts WHERE store_id = ?1) AS accounts,
    (SELECT COUNT(*) FROM legacy_history WHERE store_id = ?1) AS history,
    (SELECT COUNT(*) FROM vendors WHERE store_id = ?1) AS vendors,
    (SELECT COUNT(*) FROM customers WHERE store_id = ?1) AS customers`, storeId)!;
  return {
    asOf,
    inBalance: tb.debits === tb.credits,
    debits: tb.debits,
    monthToDate: fs.totals,
    schedules: scheds,
    counts,
    recent: all(db, `SELECT e.id, e.date, j.code AS journal_code, e.reference, e.description, e.posted_by,
      (SELECT SUM(amount) FROM entry_lines WHERE entry_id = e.id AND amount > 0) AS total
      FROM entries e JOIN journals j ON j.id = e.journal_id WHERE e.store_id = ? ORDER BY e.id DESC LIMIT 6`, storeId),
  };
}
