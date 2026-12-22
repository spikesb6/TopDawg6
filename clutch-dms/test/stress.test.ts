/** Regressions found by stress testing: messy files, repeated uploads, bad input and real-store volume. */
import { describe, expect, it } from 'vitest';
import { readReport } from '../client/src/readReport.ts';
import { openDb } from '../server/db.ts';
import { createStore } from '../server/seed.ts';
import * as sw from '../server/migrate/switch.ts';
import { parseText } from '../server/migrate/parse.ts';
import { createAccount, postEntry, setPeriod } from '../server/ledger/ledger.ts';
import { glInquiry, HISTORY_ON_SCREEN, trialBalance } from '../server/ledger/reports.ts';
import { buildSamples, CUTOVER } from '../scripts/make-samples.ts';
import { MAX_CENTS, parseAmount } from '../shared/money.ts';

const S = buildSamples();
const COA = 'cdk-chart-of-accounts.txt';
const TB = 'cdk-trial-balance-2026-11-30.csv';
const SCH = 'cdk-schedules-2026-11-30.txt';
const GL = 'cdk-gl-detail-2026-06-to-11.csv';

function setup(...files: string[]) {
  const db = openDb(':memory:');
  const sid = createStore(db, 'Stress Motors', 'live');
  const wid = sw.createSwitch(db, sid, CUTOVER, 'CDK', 't').id;
  for (const f of files) sw.addFile(db, sid, wid, f, S[f]);
  return { db, sid, wid };
}
const section = (c: ReturnType<typeof sw.check>, key: string) => c.sections.find((s) => s.key === key)!;
/** Same data, different bytes: what a second export of the same report looks like. */
const reExport = (t: string) => t + '\n\n';

describe('repeated uploads', () => {
  it('refuses the identical file', () => {
    const { db, sid, wid } = setup(COA, TB);
    expect(() => sw.addFile(db, sid, wid, 'copy.csv', S[TB])).toThrow(/already here/);
  });
  it.each([[TB, /repeats .* accounts/], [SCH, /repeats .* rows/], [GL, /repeats .* rows/]])('blocks go-live when %s is exported twice', (name, msg) => {
    const { db, sid, wid } = setup(COA, TB, SCH, GL);
    expect(sw.check(db, sid, wid).ready).toBe(true);
    sw.addFile(db, sid, wid, `2-${name}`, reExport(S[name]));
    const c = sw.check(db, sid, wid);
    expect(c.ready).toBe(false);
    expect(section(c, 'files').details!.join(' ')).toMatch(msg);
  });
  it('still accepts a trial balance split across files', () => {
    const { db, sid, wid } = setup(COA);
    sw.addFile(db, sid, wid, 'tb1.csv', 'Acct,Description,Balance\n200,CASH,500.00\n');
    sw.addFile(db, sid, wid, 'tb2.csv', 'Acct,Description,Balance\n300,PAYABLE,500.00-\n');
    expect(section(sw.check(db, sid, wid), 'files').status).not.toBe('fail');
  });
});

describe('Excel damage', () => {
  const stripped = S[TB].replace(/^"?0+(\d)/gm, '$1');
  it('matches accounts that lost their leading zeros, at go-live and in the parallel month', () => {
    expect(stripped).not.toBe(S[TB]);
    const { db, sid, wid } = setup(COA, SCH);
    sw.addFile(db, sid, wid, TB, stripped);
    const acc = section(sw.check(db, sid, wid), 'accounts');
    expect(acc.details!.join(' ')).toMatch(/lost leading zeros/);
    expect(acc.details!.join(' ')).not.toMatch(/missing from the chart/);
    sw.goLive(db, sid, wid, 't');
    expect(trialBalance(db, sid, CUTOVER).rows.some((r) => r.number === '031')).toBe(true);
    expect(sw.parallelCompare(db, sid, wid, stripped, CUTOVER).variances).toBe(0);
  });
  it('keeps 31 and 031 apart when one file has both', () => {
    const { db, sid, wid } = setup();
    sw.addFile(db, sid, wid, 'coa.csv', 'Acct,Description,Type\n031,RENT,E\n31,OTHER,E\n');
    expect(sw.loadSwitch(db, wid).rezeroed).toEqual([]);
  });
  it('reads UTF-16 and Windows text, and explains workbooks', async () => {
    const csv = 'Acct,Description,Balance\n200,CAFÉ,5.00\n';
    const u16 = new Blob([new Uint8Array([0xff, 0xfe]), Buffer.from(csv, 'utf16le')]);
    const win = new Blob([Buffer.from(csv, 'latin1')]);
    for (const b of [u16, win, new Blob([csv])]) expect(parseText(await readReport(b)).rows).toEqual([['200', 'CAFÉ', '5.00']]);
    expect(() => parseText('PK\u0003\u0004junk')).toThrow(/Excel workbook/);
  });
});

describe('reading reports', () => {
  it('keeps rows that mention a page number but still drops page headers', () => {
    expect(parseText('Date,Acct,Description,Amount\n11/01/26,200,SEE PAGE 2,5.00\nRUN 12/01/26,,,PAGE 2\n11/01/26,300,OK,5.00-\n').rows).toHaveLength(2);
    expect(parseText('ACCT   DESCRIPTION        BALANCE\n200    AD PAGE 2 NEWS       5.00\nRUN DATE 12/01/26         PAGE 2\n300    CASH                 5.00-\n').rows).toHaveLength(2);
  });
  it('refuses misplaced commas and impossible amounts instead of guessing', () => {
    for (const a of ['1.234,56', '12,34', '1,23,456.00', '99999999999999.99']) expect(parseAmount(a)).toBeUndefined();
    expect(parseAmount('1,234,567.89-')).toBe(-123456789);
  });
  it('handles 200,000 lines', () => {
    const o = ['ACCT   CONTROL#    DATE      DESCRIPTION              BALANCE'];
    for (let i = 0; i < 200_000; i++) o.push(`205    ${100000 + i}      10/08/26  ANDERSON, WEI          50,665.31`);
    expect(parseText(o.join('\n')).rows).toHaveLength(200_000);
    const { db, sid, wid } = setup(COA, TB, SCH);
    const g = ['Post Date,Acct,Jrnl,Ref#,Control,Description,Debit,Credit'];
    for (let i = 0; i < 200_000; i++) g.push(`06/15/26,${i % 2 ? '205' : '400'},40,R${i >> 1},C${i},SALE,${i % 2 ? '' : '12.50'},${i % 2 ? '12.50' : ''}`);
    sw.addFile(db, sid, wid, 'gl-detail.csv', g.join('\n'));
    expect(sw.goLive(db, sid, wid, 't').history).toBe(200_000);
    const q = glInquiry(db, sid, '205', '2020-01-01', CUTOVER);
    expect([q.history.length, q.historyTotal]).toEqual([HISTORY_ON_SCREEN, 100_000]);
    expect(q.history.at(-1)!.control).toBe('C199999'); // the latest lines, not the oldest
    expect(glInquiry(db, sid, '205', '2020-01-01', CUTOVER, undefined, { allHistory: true }).history).toHaveLength(100_000);
  }, 60_000);
});

describe('bad input never reaches the books', () => {
  const books = () => {
    const x = setup();
    createAccount(x.db, x.sid, { number: '1', name: 'Cash', type: 'asset' }, 't');
    createAccount(x.db, x.sid, { number: '2', name: 'Sales', type: 'sale' }, 't');
    return x;
  };
  const entry = (patch: object, amount = 100) => ({ journal: 'GJ', date: '2026-12-01', lines: [{ account: '1', amount }, { account: '2', amount: -amount }], ...patch }) as never;
  it.each([
    ['huge amount', entry({}, MAX_CENTS + 1)], ['null lines', entry({ lines: [null, null] })], ['object journal', entry({ journal: {} })],
    ['object memo', entry({ lines: [{ account: '1', amount: 1, memo: {} }, { account: '2', amount: -1 }] })], ['no body', undefined as never],
  ])('refuses %s with a clear error and leaves reports working', (_n, e) => {
    const { db, sid } = books();
    expect(() => postEntry(db, sid, e, 't')).toThrow(expect.objectContaining({ status: 422 }));
    expect(trialBalance(db, sid, '2026-12-31').debits).toBe(0);
  });
  it('checks accounts and months', () => {
    const { db, sid } = books();
    expect(() => createAccount(db, sid, {} as never, 't')).toThrow(/number/);
    expect(() => createAccount(db, sid, { number: '9', name: 'x', type: 'toString' as never }, 't')).toThrow(/account type/);
    expect(() => setPeriod(db, sid, '2026-13', 'closed', 't')).toThrow(/Periods look like/);
  });
});
