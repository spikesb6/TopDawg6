import { beforeAll, describe, expect, it } from 'vitest';
import { openDb, type DB } from '../server/db.ts';
import { createStore } from '../server/seed.ts';
import * as sw from '../server/migrate/switch.ts';
import { postEntry } from '../server/ledger/ledger.ts';
import { glInquiry, schedule, trialBalance } from '../server/ledger/reports.ts';
import { buildSamples, CUTOVER, VARIANCE_ACCOUNT, VARIANCE_CENTS } from '../scripts/make-samples.ts';
import { isClosed } from '../server/ledger/ledger.ts';

const samples = buildSamples();
const legacyTb = samples['cdk-trial-balance-2026-11-30.csv'];

function freshSwitch() {
  const db = openDb(':memory:');
  const sid = createStore(db, 'Sample Motors', 'live');
  const s = sw.createSwitch(db, sid, CUTOVER, 'CDK', 'tester');
  return { db, sid, wid: s.id };
}

function loadAll(db: DB, sid: number, wid: number) {
  return Object.entries(samples).map(([name, text]) => sw.addFile(db, sid, wid, name, text));
}

describe('bringing files over', () => {
  it('recognizes every sample export without help', () => {
    const { db, sid, wid } = freshSwitch();
    const got = Object.fromEntries(loadAll(db, sid, wid).map((f) => [f.filename, [f.dataset, f.errors]]));
    expect(got).toEqual({
      'cdk-chart-of-accounts.txt': ['coa', 0],
      'cdk-trial-balance-2026-11-30.csv': ['tb', 0],
      'cdk-schedules-2026-11-30.txt': ['schedule', 0],
      'cdk-gl-detail-2026-06-to-11.csv': ['gl', 0],
      'cdk-vendors.csv': ['vendors', 0],
      'cdk-customers.tsv': ['customers', 0],
    });
  });

  it('recognizes files even with unhelpful names', () => {
    const { db, sid, wid } = freshSwitch();
    expect(sw.addFile(db, sid, wid, 'export1.txt', samples['cdk-schedules-2026-11-30.txt']).dataset).toBe('schedule');
    expect(sw.addFile(db, sid, wid, 'export2.txt', samples['cdk-chart-of-accounts.txt']).dataset).toBe('coa');
    expect(sw.addFile(db, sid, wid, 'export3.csv', samples['cdk-gl-detail-2026-06-to-11.csv']).dataset).toBe('gl');
  });
});

describe('tie-out and go live', () => {
  let db: DB; let sid: number; let wid: number;
  beforeAll(() => { ({ db, sid, wid } = freshSwitch()); loadAll(db, sid, wid); });

  it('is not ready without a trial balance', () => {
    const f = freshSwitch();
    sw.addFile(f.db, f.sid, f.wid, 'coa.txt', samples['cdk-chart-of-accounts.txt']);
    const c = sw.check(f.db, f.sid, f.wid);
    expect(c.ready).toBe(false);
    expect(c.sections.find((s) => s.key === 'tb')?.status).toBe('fail');
  });

  it('catches the schedule that does not tie, to the penny', () => {
    const c = sw.check(db, sid, wid);
    expect(c.ready).toBe(true);
    const off = c.ties.filter((t) => t.variance !== 0 && t.hasItems);
    expect(off).toHaveLength(1);
    expect(off[0].account).toBe(VARIANCE_ACCOUNT);
    expect(off[0].variance).toBe(-VARIANCE_CENTS);
  });

  it('goes live with a trial balance identical to the legacy one', () => {
    const res = sw.goLive(db, sid, wid, 'tester');
    expect(res.history).toBeGreaterThan(1000);
    const cmp = sw.parallelCompare(db, sid, wid, legacyTb, CUTOVER);
    expect(cmp.variances).toBe(0);
    expect(cmp.matched).toBe(cmp.accounts);
    const tb = trialBalance(db, sid, CUTOVER);
    expect(tb.debits).toBe(tb.credits);
  });

  it('opens schedules by control number with the difference visible', () => {
    const s = schedule(db, sid, VARIANCE_ACCOUNT, CUTOVER);
    expect(s.outOfBalance).toBe(0);
    expect(s.items.find((i) => i.control === sw.UNRECONCILED)?.balance).toBe(-VARIANCE_CENTS);
    const cit = schedule(db, sid, '205', CUTOVER);
    expect(cit.items.length).toBeGreaterThan(2);
    expect(cit.items.every((i) => /^\d+$/.test(i.control))).toBe(true);
  });

  it('keeps each schedule item\'s age through the switch', () => {
    const cit = schedule(db, sid, '205', CUTOVER);
    const text = samples['cdk-schedules-2026-11-30.txt'];
    const block = text.slice(text.indexOf('\n205 '), text.indexOf('TOTAL ACCT 205'));
    const legacyDates = block.split('\n').filter((l) => /^\S*\s+\d{5}\s/.test(l)).map((l) => l.slice(19, 27).trim());
    expect(legacyDates.length).toBe(cit.items.length);
    expect(cit.items.map((i) => i.oldest.slice(5).replace('-', '/') + '/26')).toEqual(legacyDates);
    expect(cit.items.some((i) => i.days > 0)).toBe(true);
  });

  it('keeps legacy history searchable in GL inquiry', () => {
    const g = glInquiry(db, sid, '200', '2026-06-01', CUTOVER);
    expect(g.history.length).toBeGreaterThan(100);
  });

  it('locks the months the old system owns', () => {
    expect(isClosed(db, sid, '2026-11')).toBe(true);
    expect(isClosed(db, sid, '2026-06')).toBe(true);
    expect(isClosed(db, sid, '2026-12')).toBe(false);
  });

  it('rolls back cleanly before live work, and not after', () => {
    sw.rollback(db, sid, wid, 'tester');
    expect(trialBalance(db, sid, CUTOVER, { includeZero: true }).rows).toHaveLength(0);
    expect(isClosed(db, sid, '2026-11')).toBe(false);
    sw.goLive(db, sid, wid, 'tester');
    postEntry(db, sid, { journal: 'GJ', date: '2026-12-02', lines: [{ account: '031', amount: 100 }, { account: '200', amount: -100 }] }, 'tester');
    expect(() => sw.rollback(db, sid, wid, 'tester')).toThrow(/can no longer be rolled back/);
  });

  it('parallel month flags accounts that differ', () => {
    const cmp = sw.parallelCompare(db, sid, wid, legacyTb, '2026-12-31');
    expect(cmp.variances).toBe(2);
    expect(cmp.rows.filter((r) => r.variance).map((r) => [r.account, r.variance])).toEqual([['031', 100], ['200', -100]]);
  });
});

describe('account map', () => {
  it('combines two legacy accounts into one and blocks dropping an account with a balance', () => {
    const { db, sid, wid } = freshSwitch();
    loadAll(db, sid, wid);
    sw.saveAccountMap(db, sid, wid, [{ legacy: '202', action: 'map', target: '200', name: 'Cash in bank - operating', type: 'asset' }]);
    let c = sw.check(db, sid, wid);
    expect(c.ready).toBe(true);
    expect(c.sections.find((s) => s.key === 'accounts')?.summary).toMatch(/1 combined/);
    sw.saveAccountMap(db, sid, wid, [{ legacy: '250', action: 'ignore' }]);
    c = sw.check(db, sid, wid);
    expect(c.ready).toBe(false);
    expect(c.sections.find((s) => s.key === 'accounts')?.details?.join(' ')).toMatch(/still have a balance: 250/);
    sw.resetAccountMap(db, sid, wid);
    sw.saveAccountMap(db, sid, wid, [{ legacy: '202', action: 'map', target: '200', name: 'Cash in bank - operating', type: 'asset' }]);
    sw.goLive(db, sid, wid, 'tester');
    const cmp = sw.parallelCompare(db, sid, wid, legacyTb, CUTOVER);
    expect(cmp.variances).toBe(0);
    expect(cmp.rows.find((r) => r.account === '200')?.legacyAccounts).toEqual(['200', '202']);
  });
});
