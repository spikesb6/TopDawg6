import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, type DB } from '../server/db.ts';
import { createStore } from '../server/seed.ts';
import { createAccount, getEntry, postEntry, reverseEntry, setPeriod } from '../server/ledger/ledger.ts';
import { financialStatement, glInquiry, schedule, trialBalance } from '../server/ledger/reports.ts';

let db: DB;
let sid: number;

beforeEach(() => {
  db = openDb(':memory:');
  sid = createStore(db, 'Test', 'live');
  createAccount(db, sid, { number: '200', name: 'Cash', type: 'asset' }, 't');
  createAccount(db, sid, { number: '205', name: 'Contracts in transit', type: 'asset', scheduled: true }, 't');
  createAccount(db, sid, { number: '300', name: 'Accounts payable', type: 'liability', scheduled: true }, 't');
  createAccount(db, sid, { number: '400', name: 'Sales new', type: 'sale', department: 'New' }, 't');
  createAccount(db, sid, { number: '031', name: 'Rent', type: 'expense', department: 'Admin' }, 't');
});

const post = (e: Partial<Parameters<typeof postEntry>[2]> & { lines: { account: string; control?: string; amount: number }[] }) =>
  postEntry(db, sid, { journal: 'GJ', date: '2026-12-01', ...e }, 'tester');

describe('posting rules', () => {
  it('posts a balanced entry', () => {
    const id = post({ lines: [{ account: '205', control: 'D1', amount: 1000 }, { account: '400', amount: -1000 }] });
    expect(getEntry(db, sid, id).lines).toHaveLength(2);
  });
  it('refuses an out-of-balance entry and says by how much', () => {
    expect(() => post({ lines: [{ account: '200', amount: 1000 }, { account: '400', amount: -900 }] })).toThrow('out of balance by 1.00 (too many debits)');
  });
  it('requires a control number on scheduled accounts', () => {
    expect(() => post({ lines: [{ account: '205', amount: 1000 }, { account: '400', amount: -1000 }] })).toThrow(/205 .*needs a control number/);
  });
  it('refuses unknown accounts and journals', () => {
    expect(() => post({ lines: [{ account: '999', amount: 1 }, { account: '400', amount: -1 }] })).toThrow(/999 does not exist/);
    expect(() => post({ journal: 'ZZ', lines: [{ account: '200', amount: 1 }, { account: '400', amount: -1 }] })).toThrow(/Journal "ZZ"/);
  });
  it('refuses postings into a closed month', () => {
    setPeriod(db, sid, '2026-12', 'closed', 't');
    expect(() => post({ lines: [{ account: '200', amount: 1 }, { account: '400', amount: -1 }] })).toThrow(/2026-12 is closed/);
    setPeriod(db, sid, '2026-12', 'open', 't');
    expect(post({ lines: [{ account: '200', amount: 1 }, { account: '400', amount: -1 }] })).toBeGreaterThan(0);
  });
  it('nothing is written when a posting fails', () => {
    try { post({ lines: [{ account: '200', amount: 5 }, { account: '400', amount: -4 }] }); } catch { /* expected */ }
    expect(trialBalance(db, sid, '2026-12-31').rows).toHaveLength(0);
  });
});

describe('reversals', () => {
  it('posts the exact opposite and links both entries', () => {
    const id = post({ lines: [{ account: '031', amount: 250000 }, { account: '300', control: 'V1', amount: -250000 }] });
    const rev = reverseEntry(db, sid, id, '2026-12-02', 'tester');
    expect(getEntry(db, sid, id).reversed_by_entry_id).toBe(rev);
    expect(getEntry(db, sid, rev).lines.map((l) => l.amount)).toEqual([-250000, 250000]);
    expect(trialBalance(db, sid, '2026-12-31').rows).toHaveLength(0);
    expect(() => reverseEntry(db, sid, id, '2026-12-03', 't')).toThrow(/already reversed/);
  });
});

describe('reports', () => {
  beforeEach(() => {
    post({ date: '2026-10-01', lines: [{ account: '205', control: 'D1', amount: 100000 }, { account: '400', amount: -100000 }] });
    post({ date: '2026-12-01', lines: [{ account: '205', control: 'D2', amount: 50000 }, { account: '400', amount: -50000 }] });
    post({ date: '2026-12-05', lines: [{ account: '200', amount: 30000 }, { account: '205', control: 'D1', amount: -30000 }] });
  });
  it('trial balance balances and respects the as-of date', () => {
    const tb = trialBalance(db, sid, '2026-12-31');
    expect(tb.debits).toBe(tb.credits);
    expect(tb.debits).toBe(150000);
    expect(trialBalance(db, sid, '2026-10-31').debits).toBe(100000);
  });
  it('GL inquiry carries a running balance from the beginning balance', () => {
    const g = glInquiry(db, sid, '205', '2026-12-01', '2026-12-31');
    expect(g.beginning).toBe(100000);
    expect(g.lines.map((l) => l.balance)).toEqual([150000, 120000]);
    expect(g.ending).toBe(120000);
  });
  it('schedule groups by control, ties to the GL and ages FIFO', () => {
    const s = schedule(db, sid, '205', '2026-12-18');
    expect(s.items.map((i) => [i.control, i.balance, i.days])).toEqual([['D1', 70000, 78], ['D2', 50000, 17]]);
    expect(s.outOfBalance).toBe(0);
    expect(s.buckets.d61).toBe(70000);
  });
  it('financial statement shows sales positive by department', () => {
    const fs = financialStatement(db, sid, '2026-12-01', '2026-12-31');
    expect(fs.blocks[0].department).toBe('New');
    expect(fs.blocks[0].totalSales).toBe(50000);
  });
});
