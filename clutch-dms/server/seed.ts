import { all, one, run, tx, type DB } from './db.ts';
import { createAccount, DEFAULT_JOURNALS, ensureJournal, postEntry, setPeriod } from './ledger/ledger.ts';
import { DEALER_CHART, simulate, VENDORS } from './sim.ts';
import { today } from '../shared/money.ts';

/** Cutover tasks by department, with days relative to the cutover date. */
export const CHECKLIST_TEMPLATE: [string, string, string, number][] = [
  ['Accounting', 'Pick the cutover date', 'Month end is easiest: the old system closes the month, Clutch opens the next one.', -60],
  ['Accounting', 'Train on the practice store', 'Each person posts entries, pulls a schedule and runs a trial balance in the practice store.', -45],
  ['Accounting', 'Run a test switch with last month\'s files', 'Export last month\'s files and run them through the Switch Center to find surprises early.', -30],
  ['Accounting', 'Clean up old schedule items', 'Clear stale items and zero-balance controls so they don\'t come over.', -21],
  ['IT', 'Confirm workstations and printers', 'Clutch runs in a browser. Check every accounting PC opens it.', -21],
  ['F&I', 'List contracts in transit', 'Confirm every unfunded deal is on the CIT schedule.', -7],
  ['Parts', 'Count parts inventory', 'Physical count so the parts inventory balance is right at cutover.', -3],
  ['Service', 'Close or list open repair orders', 'Close what you can; list work in process for the WIP schedule.', -2],
  ['Accounting', 'Export final files from the old system', 'Chart of accounts, trial balance, schedules, GL detail, vendors, customers as of the cutover date.', 0],
  ['Accounting', 'Tie out and go live', 'Load the files, clear every red item on the tie-out, and go live.', 1],
  ['Payroll', 'Run the first payroll entry in Clutch', 'Post the payroll journal entry in Clutch instead of the old system.', 7],
  ['Accounting', 'Parallel month', 'Compare the old system\'s month-end trial balance with Clutch\'s.', 30],
  ['Accounting', 'Clear UNRECONCILED items', 'Work any schedule differences that came over to zero.', 30],
  ['Accounting', 'Cancel the old system', 'History is in Clutch; give notice on the old contract.', 45],
];

export function seedChecklist(db: DB, storeId: number) {
  if (one(db, 'SELECT 1 FROM checklist_items WHERE store_id = ?', storeId)) return;
  CHECKLIST_TEMPLATE.forEach(([dept, title, detail, offset], i) => {
    run(db, 'INSERT INTO checklist_items (store_id, department, title, detail, offset_days, sort) VALUES (?, ?, ?, ?, ?, ?)', storeId, dept, title, detail, offset, i);
  });
}

export function createStore(db: DB, name: string, kind: 'live' | 'practice', legacy = 'CDK'): number {
  const r = run(db, 'INSERT INTO stores (name, kind, legacy_system) VALUES (?, ?, ?)', name.trim(), kind, legacy);
  const id = Number(r.lastInsertRowid);
  for (const [code, jname] of DEFAULT_JOURNALS) ensureJournal(db, id, code, jname);
  seedChecklist(db, id);
  return id;
}

export function seedPracticeStore(db: DB, asOf = today()): number {
  return tx(db, () => {
    const id = createStore(db, 'Practice Store', 'practice');
    for (const a of DEALER_CHART) createAccount(db, id, a, 'system');
    const [y, m] = asOf.split('-').map(Number);
    const start = new Date(Date.UTC(y, m - 1 - 3, 1));
    const sim = simulate({ seed: 7, startYear: start.getUTCFullYear(), startMonth: start.getUTCMonth() + 1, end: asOf });
    const names = ['Dana (controller)', 'Luis (AP)', 'Priya (AR)'];
    sim.entries.forEach((e, i) => postEntry(db, id, e, e.journal === 'CNV' ? 'system' : names[i % names.length], { source: e.journal === 'CNV' ? 'conversion' : 'manual', allowClosed: true }));
    for (const v of VENDORS) {
      run(db, 'INSERT INTO vendors (store_id, number, name, address, city, state, zip, phone, terms, tax_id, is_1099) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', id, ...v.slice(0, 9) as string[], v[9] ? 1 : 0);
    }
    for (const c of sim.customers) {
      run(db, 'INSERT INTO customers (store_id, number, name, address, city, state, zip, phone, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, c.number, c.name, c.address, c.city, c.state, c.zip, c.phone, c.email);
    }
    // The months before the current one are closed, like a real store mid-month.
    const periods = all<{ p: string }>(db, 'SELECT DISTINCT substr(date,1,7) AS p FROM entries WHERE store_id = ?', id).map((r) => r.p).sort();
    for (const p of periods) if (p < asOf.slice(0, 7)) setPeriod(db, id, p, 'closed', 'system');
    run(db, "UPDATE checklist_items SET status = 'done' WHERE store_id = ? AND offset_days <= -30", id);
    return id;
  });
}

export function ensureSeed(db: DB) {
  if (!one(db, 'SELECT 1 FROM stores LIMIT 1')) seedPracticeStore(db);
}
