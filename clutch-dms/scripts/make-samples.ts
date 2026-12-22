/**
 * Writes realistic legacy DMS exports for "Sample Motors" as of the cutover date into samples/.
 * Formats deliberately vary the way real exports do: fixed-width reports with page headers and
 * subtotals, trailing-minus negatives, grouped rows that print the account once, quoted CSV, and TSV.
 * One schedule item is off by $125.00 so the tie-out has something real to catch.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.ts';
import { createStore } from '../server/seed.ts';
import { createAccount, postEntry } from '../server/ledger/ledger.ts';
import { schedule, trialBalance } from '../server/ledger/reports.ts';
import { all } from '../server/db.ts';
import { DEALER_CHART, simulate, VENDORS } from '../server/sim.ts';
import { formatCents } from '../shared/money.ts';

export const CUTOVER = '2026-11-30';
export const VARIANCE_ACCOUNT = '222';
export const VARIANCE_CENTS = 12500;

const legacyAmt = (c: number) => (c < 0 ? `${formatCents(-c)}-` : formatCents(c));
const mdY = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(2, 4)}`;
const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s.padEnd(n));
const lpad = (s: string, n: number) => s.padStart(n);
const TYPE_CODE: Record<string, string> = { asset: 'A', liability: 'L', equity: 'C', sale: 'S', cogs: 'K', expense: 'E' };
const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function buildSamples(): Record<string, string> {
  const db = openDb(':memory:');
  const id = createStore(db, 'Sample Motors', 'live');
  for (const a of DEALER_CHART) createAccount(db, id, a, 'legacy');
  const sim = simulate({ seed: 42, startYear: 2026, startMonth: 6, end: CUTOVER });
  for (const e of sim.entries) postEntry(db, id, e, 'legacy', { allowClosed: true });

  const files: Record<string, string> = {};
  const runLine = (title: string, page: number) =>
    `SAMPLE MOTORS INC                      ${pad(title, 30)}  RUN ${mdY('2026-12-01')} 06:14    PAGE ${page}`;

  // Chart of accounts: fixed-width report.
  {
    const out: string[] = [];
    const header = `${pad('ACCT', 8)}${pad('DESCRIPTION', 36)}${pad('TYPE', 6)}${pad('DEPT', 12)}SCHED`;
    DEALER_CHART.forEach((a, i) => {
      if (i % 25 === 0) {
        if (i) out.push('\f');
        out.push(runLine('CHART OF ACCOUNTS LISTING', i / 25 + 1), '', header, '-'.repeat(68));
      }
      const sched = a.scheduled ? String(10 + DEALER_CHART.filter((x) => x.scheduled).indexOf(a)).padStart(2, '0') : '';
      out.push(`${pad(a.number, 8)}${pad(a.name.toUpperCase(), 36)}${pad(TYPE_CODE[a.type], 6)}${pad(a.department.toUpperCase(), 12)}${sched}`);
    });
    out.push('', `*** END OF REPORT ***  ${DEALER_CHART.length} RECORDS LISTED`);
    files['cdk-chart-of-accounts.txt'] = out.join('\n') + '\n';
  }

  // Trial balance: CSV with quoted trailing-minus amounts.
  {
    const tb = trialBalance(db, id, CUTOVER, { includeZero: false });
    const out = ['Account,Description,Ending Balance'];
    for (const r of tb.rows) out.push([r.number, csvCell(r.name.toUpperCase()), csvCell(legacyAmt(r.balance))].join(','));
    out.push(`,TOTAL,${csvCell(legacyAmt(0))}`);
    files['cdk-trial-balance-2026-11-30.csv'] = out.join('\n') + '\n';
  }

  // Schedules: fixed-width, grouped by account (account printed once), subtotals, page breaks.
  {
    const out: string[] = [];
    const header = `${pad('ACCT', 7)}${pad('CONTROL#', 12)}${pad('DATE', 10)}${pad('REF#', 10)}${pad('DESCRIPTION', 32)}${lpad('BALANCE', 14)}`;
    let page = 1;
    let onPage = 0;
    const pageHeader = () => { if (page > 1) out.push('\f'); out.push(runLine('SCHEDULE OF ACCOUNTS', page), `AS OF ${mdY(CUTOVER)}`, '', header, '='.repeat(85)); onPage = 0; page++; };
    pageHeader();
    let tweaked = false;
    for (const a of DEALER_CHART.filter((x) => x.scheduled)) {
      const s = schedule(db, id, a.number, CUTOVER);
      if (!s.items.length) continue;
      s.items.forEach((it, i) => {
        if (onPage >= 45) pageHeader();
        let bal = it.balance;
        if (a.number === VARIANCE_ACCOUNT && !tweaked) { bal += VARIANCE_CENTS; tweaked = true; }
        out.push(`${pad(i === 0 ? a.number : '', 7)}${pad(it.control, 12)}${pad(mdY(it.oldest), 10)}${pad(String(1000 + i), 10)}${pad(it.memo.toUpperCase(), 32)}${lpad(legacyAmt(bal), 14)}`);
        onPage++;
      });
      out.push(`${' '.repeat(7)}${'-'.repeat(78)}`, `TOTAL ACCT ${a.number}${' '.repeat(60)}${lpad(legacyAmt(s.total), 14)}`, '');
      onPage += 3;
    }
    out.push('*** END OF REPORT ***');
    files['cdk-schedules-2026-11-30.txt'] = out.join('\n') + '\n';
  }

  // GL detail: CSV with separate debit and credit columns, MM/DD/YY dates.
  {
    const rows = all<{ date: string; number: string; code: string; reference: string; control: string; memo: string; description: string; amount: number }>(db, `
      SELECT e.date, a.number, j.code, e.reference, l.control, l.memo, e.description, l.amount FROM entry_lines l
      JOIN entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id JOIN journals j ON j.id = e.journal_id
      WHERE e.store_id = ? AND e.date >= '2026-06-01' ORDER BY e.date, e.id, l.id`, id);
    const jr: Record<string, string> = { GJ: '10', CR: '20', CD: '30', SJ: '40', PJ: '50', PR: '60' };
    const out = ['Post Date,Acct,Jrnl,Ref#,Control,Description,Debit,Credit'];
    for (const r of rows) {
      out.push([mdY(r.date), r.number, jr[r.code] ?? r.code, csvCell(r.reference), csvCell(r.control), csvCell((r.memo || r.description).toUpperCase()),
        r.amount > 0 ? (r.amount / 100).toFixed(2) : '', r.amount < 0 ? (-r.amount / 100).toFixed(2) : ''].join(','));
    }
    files['cdk-gl-detail-2026-06-to-11.csv'] = out.join('\n') + '\n';
  }

  // Vendors: CSV.
  {
    const out = ['Vendor #,Vendor Name,Address,City,State,Zip,Phone,Terms,Fed ID,1099'];
    for (const v of VENDORS) out.push([v[0], csvCell(v[1]), csvCell(v[2]), v[3], v[4], v[5], v[6], v[7], v[8], v[9] ? 'Y' : 'N'].join(','));
    files['cdk-vendors.csv'] = out.join('\n') + '\n';
  }

  // Customers: tab-delimited.
  {
    const out = ['Cust No\tName\tAddress\tCity\tState\tZip\tHome Phone\tEmail'];
    for (const c of sim.customers) out.push([c.number, c.name, c.address, c.city, c.state, c.zip, c.phone, c.email].join('\t'));
    files['cdk-customers.tsv'] = out.join('\n') + '\n';
  }
  return files;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'samples');
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(buildSamples())) {
    writeFileSync(join(dir, name), text);
    console.log(`wrote samples/${name} (${text.split('\n').length - 1} lines)`);
  }
}
