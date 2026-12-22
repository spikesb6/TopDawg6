/** Double-entry ledger: accounts, journals, posting rules, periods. Amounts are integer cents, debit positive. */
import { all, audit, one, run, tx, type DB } from '../db.ts';
import { MAX_CENTS, periodOf, parseDate } from '../../shared/money.ts';
import type { AccountType } from '../migrate/normalize.ts';

export class AppError extends Error {
  constructor(message: string, public status = 400, public details?: unknown) { super(message); }
}

export interface Account { id: number; number: string; name: string; type: AccountType; department: string; scheduled: number; active: number }
export interface Journal { id: number; code: string; name: string }

export const DEPARTMENTS = ['New', 'Used', 'F&I', 'Service', 'Parts', 'Body Shop', 'Admin'];

export const NORMAL_DEBIT: Record<AccountType, boolean> = {
  asset: true, expense: true, cogs: true, liability: false, equity: false, sale: false,
};

// ---------- accounts ----------

export function listAccounts(db: DB, storeId: number): (Account & { balance: number })[] {
  return all(db, `
    SELECT a.id, a.number, a.name, a.type, a.department, a.scheduled, a.active,
           COALESCE(SUM(l.amount), 0) AS balance
    FROM accounts a LEFT JOIN entry_lines l ON l.account_id = a.id
    WHERE a.store_id = ? GROUP BY a.id ORDER BY a.number`, storeId);
}

export function accountByNumber(db: DB, storeId: number, number: string): Account | undefined {
  return one<Account>(db, 'SELECT id, number, name, type, department, scheduled, active FROM accounts WHERE store_id = ? AND number = ?', storeId, number);
}

export interface AccountInput { number: string; name: string; type: AccountType; department?: string; scheduled?: boolean; active?: boolean }

function checkAccountInput(a: Partial<AccountInput>) {
  if (!a || typeof a !== 'object') throw new AppError('Send the account details.');
  if (a.number !== undefined && (typeof a.number !== 'string' || !/^[A-Za-z0-9.\-]{1,20}$/.test(a.number))) throw new AppError('Account numbers use letters, digits, dots and dashes (up to 20).');
  if (a.name !== undefined && (typeof a.name !== 'string' || !a.name.trim())) throw new AppError('Give the account a name.');
  if (a.type !== undefined && !Object.hasOwn(NORMAL_DEBIT, String(a.type))) throw new AppError('Pick an account type.');
  if (a.department !== undefined && typeof a.department !== 'string') throw new AppError('Pick a department.');
}

export function createAccount(db: DB, storeId: number, a: AccountInput, actor: string, switchId: number | null = null): Account {
  checkAccountInput(a);
  if (a.number === undefined) throw new AppError('Give the account a number.');
  if (a.name === undefined) throw new AppError('Give the account a name.');
  if (a.type === undefined) throw new AppError('Pick an account type.');
  if (accountByNumber(db, storeId, a.number)) throw new AppError(`Account ${a.number} already exists.`, 409);
  run(db, 'INSERT INTO accounts (store_id, number, name, type, department, scheduled, active, created_by_switch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    storeId, a.number, a.name.trim(), a.type, a.department ?? '', a.scheduled ? 1 : 0, a.active === false ? 0 : 1, switchId);
  if (!switchId) audit(db, storeId, actor, 'account.create', a);
  return accountByNumber(db, storeId, a.number)!;
}

export function updateAccount(db: DB, storeId: number, id: number, patch: Partial<AccountInput>, actor: string): Account {
  checkAccountInput(patch);
  const cur = one<Account>(db, 'SELECT * FROM accounts WHERE id = ? AND store_id = ?', id, storeId);
  if (!cur) throw new AppError('Account not found.', 404);
  if (patch.number && patch.number !== cur.number) throw new AppError('Account numbers cannot change once created. Create a new account and move the balance with an entry.');
  run(db, 'UPDATE accounts SET name = ?, type = ?, department = ?, scheduled = ?, active = ? WHERE id = ?',
    patch.name?.trim() ?? cur.name, patch.type ?? cur.type, patch.department ?? cur.department,
    patch.scheduled === undefined ? cur.scheduled : patch.scheduled ? 1 : 0,
    patch.active === undefined ? cur.active : patch.active ? 1 : 0, id);
  audit(db, storeId, actor, 'account.update', { id, ...patch });
  return one<Account>(db, 'SELECT id, number, name, type, department, scheduled, active FROM accounts WHERE id = ?', id)!;
}

// ---------- journals ----------

export function listJournals(db: DB, storeId: number): Journal[] {
  return all(db, 'SELECT id, code, name FROM journals WHERE store_id = ? ORDER BY code', storeId);
}

export function ensureJournal(db: DB, storeId: number, code: string, name: string): Journal {
  const j = one<Journal>(db, 'SELECT id, code, name FROM journals WHERE store_id = ? AND code = ?', storeId, code);
  if (j) return j;
  run(db, 'INSERT INTO journals (store_id, code, name) VALUES (?, ?, ?)', storeId, code, name);
  return one<Journal>(db, 'SELECT id, code, name FROM journals WHERE store_id = ? AND code = ?', storeId, code)!;
}

export const DEFAULT_JOURNALS: [string, string][] = [
  ['GJ', 'General journal'], ['CR', 'Cash receipts'], ['CD', 'Cash disbursements'], ['SJ', 'Sales journal'],
  ['PJ', 'Purchases journal'], ['PR', 'Payroll'], ['CNV', 'Conversion (opening balances)'],
];

// ---------- periods ----------

export function isClosed(db: DB, storeId: number, period: string): boolean {
  return !!one(db, "SELECT 1 FROM periods WHERE store_id = ? AND period = ? AND status = 'closed'", storeId, period);
}

export function listPeriods(db: DB, storeId: number) {
  return all<{ period: string; status: string; closed_at: string | null; closed_by: string | null; entries: number; activity: number }>(db, `
    WITH p AS (
      SELECT period FROM periods WHERE store_id = ?1
      UNION SELECT substr(date, 1, 7) FROM entries WHERE store_id = ?1
    )
    SELECT p.period, COALESCE(pr.status, 'open') AS status, pr.closed_at, pr.closed_by,
      (SELECT COUNT(*) FROM entries e WHERE e.store_id = ?1 AND substr(e.date,1,7) = p.period) AS entries,
      (SELECT COALESCE(SUM(CASE WHEN l.amount > 0 THEN l.amount ELSE 0 END), 0) FROM entries e JOIN entry_lines l ON l.entry_id = e.id
        WHERE e.store_id = ?1 AND substr(e.date,1,7) = p.period) AS activity
    FROM p LEFT JOIN periods pr ON pr.store_id = ?1 AND pr.period = p.period
    ORDER BY p.period DESC`, storeId);
}

export function setPeriod(db: DB, storeId: number, period: string, status: 'open' | 'closed', actor: string, switchId: number | null = null) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) throw new AppError('Periods look like 2026-11.');
  run(db, `INSERT INTO periods (store_id, period, status, closed_at, closed_by, closed_by_switch) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (store_id, period) DO UPDATE SET status = excluded.status, closed_at = excluded.closed_at, closed_by = excluded.closed_by, closed_by_switch = excluded.closed_by_switch`,
    storeId, period, status, status === 'closed' ? new Date().toISOString() : null, status === 'closed' ? actor : null, switchId);
  audit(db, storeId, actor, status === 'closed' ? 'period.close' : 'period.reopen', period);
}

// ---------- posting ----------

/** itemDate: when a schedule item really started (opening lines keep the old system's date so aging survives the switch). */
export interface LineInput { account: string; control?: string; memo?: string; amount: number; itemDate?: string | null }
export interface EntryInput { journal: string; date: string; reference?: string; description?: string; lines: LineInput[] }

export interface PostOptions { source?: string; switchId?: number | null; allowClosed?: boolean; reversesEntryId?: number }

/** Every rule a posting must pass, with messages an accountant would recognize. */
export function validateEntry(db: DB, storeId: number, e: EntryInput, opts: PostOptions = {}): { errors: string[]; accounts: Map<string, Account>; journal?: Journal } {
  const errors: string[] = [];
  const accounts = new Map<string, Account>();
  // Requests arrive as untyped JSON, so check the shape before the accounting rules.
  if (!e || typeof e !== 'object') return { errors: ['Send an entry with a journal, a date and lines.'], accounts };
  const isText = (v: unknown) => v == null || typeof v === 'string';
  if (![e.journal, e.date, e.reference, e.description].every(isText)) errors.push('Journal, date, reference and description must be text.');
  if (!Array.isArray(e.lines)) errors.push('An entry needs at least two lines.');
  else e.lines.forEach((l, i) => {
    if (!l || typeof l !== 'object' || ![l.account, l.control, l.memo, l.itemDate].every(isText)) errors.push(`Line ${i + 1}: account, control and memo must be text.`);
  });
  if (errors.length) return { errors, accounts };
  const journal = one<Journal>(db, 'SELECT id, code, name FROM journals WHERE store_id = ? AND code = ?', storeId, e.journal ?? '');
  if (!journal) errors.push(`Journal "${e.journal}" does not exist.`);
  const date = parseDate(e.date);
  if (!date || date !== e.date) errors.push('Enter the date as YYYY-MM-DD.');
  else if (!opts.allowClosed && isClosed(db, storeId, periodOf(date))) errors.push(`${periodOf(date)} is closed. Reopen the month or date the entry in an open month.`);
  if (e.lines.length < 2) errors.push('An entry needs at least two lines.');
  let total = 0;
  e.lines.forEach((l, i) => {
    const n = i + 1;
    if (!Number.isInteger(l.amount) || l.amount === 0) errors.push(`Line ${n}: amount must be a non-zero amount in cents.`);
    else if (Math.abs(l.amount) > MAX_CENTS) errors.push(`Line ${n}: amount must be under 10 billion dollars.`);
    else total += l.amount;
    const acct = accountByNumber(db, storeId, String(l.account ?? '').trim());
    if (!acct) { errors.push(`Line ${n}: account ${l.account || '(blank)'} does not exist.`); return; }
    accounts.set(acct.number, acct);
    if (!acct.active) errors.push(`Line ${n}: account ${acct.number} is inactive.`);
    if (acct.scheduled && !String(l.control ?? '').trim()) errors.push(`Line ${n}: account ${acct.number} (${acct.name}) is on a schedule, so it needs a control number.`);
  });
  if (total !== 0 && errors.every((x) => !x.includes('amount must'))) {
    const off = (Math.abs(total) / 100).toFixed(2);
    errors.push(`Entry is out of balance by ${off} (${total > 0 ? 'too many debits' : 'too many credits'}).`);
  }
  return { errors, accounts, journal };
}

export function postEntry(db: DB, storeId: number, e: EntryInput, actor: string, opts: PostOptions = {}): number {
  return tx(db, () => {
    const { errors, accounts, journal } = validateEntry(db, storeId, e, opts);
    if (errors.length) throw new AppError(errors[0], 422, errors);
    const res = run(db, `INSERT INTO entries (store_id, journal_id, date, reference, description, source, switch_id, reverses_entry_id, posted_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, storeId, journal!.id, e.date, (e.reference ?? '').trim(), (e.description ?? '').trim(),
      opts.source ?? 'manual', opts.switchId ?? null, opts.reversesEntryId ?? null, actor);
    const id = Number(res.lastInsertRowid);
    const ins = db.prepare('INSERT INTO entry_lines (entry_id, account_id, control, memo, amount, item_date) VALUES (?, ?, ?, ?, ?, ?)');
    for (const l of e.lines) {
      const itemDate = l.itemDate && parseDate(l.itemDate) === l.itemDate && l.itemDate <= e.date ? l.itemDate : null;
      ins.run(id, accounts.get(String(l.account).trim())!.id, String(l.control ?? '').trim().toUpperCase(), (l.memo ?? '').trim(), l.amount, itemDate);
    }
    if (!opts.switchId) audit(db, storeId, actor, 'entry.post', { id, journal: e.journal, date: e.date, reference: e.reference });
    return id;
  });
}

export function reverseEntry(db: DB, storeId: number, entryId: number, date: string, actor: string): number {
  return tx(db, () => {
    const e = getEntry(db, storeId, entryId);
    if (e.reversed_by_entry_id) throw new AppError(`Entry ${entryId} was already reversed by entry ${e.reversed_by_entry_id}.`);
    if (e.reverses_entry_id) throw new AppError('This entry is itself a reversal. Post a new entry instead.');
    if (e.source === 'conversion') throw new AppError('Conversion entries are undone from the Switch Center (roll back), not reversed.');
    const id = postEntry(db, storeId, {
      journal: e.journal_code, date, reference: `REV ${e.reference}`.trim(), description: `Reverses entry ${entryId}${e.description ? ': ' + e.description : ''}`,
      lines: e.lines.map((l) => ({ account: l.account_number, control: l.control, memo: l.memo, amount: -l.amount })),
    }, actor, { reversesEntryId: entryId, source: 'reversal' });
    run(db, 'UPDATE entries SET reversed_by_entry_id = ? WHERE id = ?', id, entryId);
    return id;
  });
}

export interface EntryRow { id: number; date: string; journal_code: string; reference: string; description: string; source: string; posted_by: string; posted_at: string; reverses_entry_id: number | null; reversed_by_entry_id: number | null; total: number }
export interface EntryLineRow { id: number; account_number: string; account_name: string; control: string; memo: string; amount: number }

export function getEntry(db: DB, storeId: number, id: number): EntryRow & { lines: EntryLineRow[] } {
  const e = one<EntryRow>(db, `SELECT e.id, e.date, j.code AS journal_code, e.reference, e.description, e.source, e.posted_by, e.posted_at,
    e.reverses_entry_id, e.reversed_by_entry_id,
    (SELECT COALESCE(SUM(amount),0) FROM entry_lines WHERE entry_id = e.id AND amount > 0) AS total
    FROM entries e JOIN journals j ON j.id = e.journal_id WHERE e.id = ? AND e.store_id = ?`, id, storeId);
  if (!e) throw new AppError('Entry not found.', 404);
  const lines = all<EntryLineRow>(db, `SELECT l.id, a.number AS account_number, a.name AS account_name, l.control, l.memo, l.amount
    FROM entry_lines l JOIN accounts a ON a.id = l.account_id WHERE l.entry_id = ? ORDER BY l.id`, id);
  return { ...e, lines };
}

export function listEntries(db: DB, storeId: number, q: { from?: string; to?: string; journal?: string; search?: string; limit?: number }) {
  const where = ['e.store_id = ?'];
  const params: (string | number)[] = [storeId];
  if (q.from) { where.push('e.date >= ?'); params.push(q.from); }
  if (q.to) { where.push('e.date <= ?'); params.push(q.to); }
  if (q.journal) { where.push('j.code = ?'); params.push(q.journal); }
  if (q.search) {
    where.push(`(e.reference LIKE ? OR e.description LIKE ? OR CAST(e.id AS TEXT) = ? OR EXISTS (SELECT 1 FROM entry_lines l WHERE l.entry_id = e.id AND (l.control LIKE ? OR l.memo LIKE ?)))`);
    const like = `%${q.search}%`;
    params.push(like, like, q.search, like, like);
  }
  params.push(Math.min(q.limit ?? 500, 2000));
  return all<EntryRow>(db, `SELECT e.id, e.date, j.code AS journal_code, e.reference, e.description, e.source, e.posted_by, e.posted_at,
    e.reverses_entry_id, e.reversed_by_entry_id,
    (SELECT COALESCE(SUM(amount),0) FROM entry_lines WHERE entry_id = e.id AND amount > 0) AS total
    FROM entries e JOIN journals j ON j.id = e.journal_id WHERE ${where.join(' AND ')}
    ORDER BY e.date DESC, e.id DESC LIMIT ?`, ...params);
}
