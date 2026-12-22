import { describe, expect, it } from 'vitest';
import { parseAmount, parseDate } from '../shared/money.ts';
import { parseText } from '../server/migrate/parse.ts';
import { autoMap, detectDataset } from '../server/migrate/profiles.ts';
import { normalize, readDepartment, type TbRec, type SchedRec } from '../server/migrate/normalize.ts';

describe('legacy amounts', () => {
  it.each([
    ['1234.56', 123456], ['1,234.56', 123456], ['-1,234.56', -123456], ['1,234.56-', -123456],
    ['(1,234.56)', -123456], ['$1,234.56', 123456], ['1,234.56CR', -123456], ['1,234.56 DR', 123456],
    ['.5', 50], ['0.00', 0], ['12', 1200], ['$-5.10', -510], ['0.105', 11], ['1,000,000.01-', -100000001],
  ])('%s → %i cents', (s, c) => expect(parseAmount(s)).toBe(c));
  it('blank is null, junk is undefined', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('  ')).toBeNull();
    expect(parseAmount('abc')).toBeUndefined();
    expect(parseAmount('12.3.4')).toBeUndefined();
  });
  it('never uses floating point', () => {
    expect(parseAmount('0.29')).toBe(29);
    expect(parseAmount('1.15')).toBe(115);
    expect(parseAmount('4.35')).toBe(435);
  });
});

describe('legacy dates', () => {
  it.each([
    ['11/30/26', '2026-11-30'], ['11/30/2026', '2026-11-30'], ['1-5-26', '2026-01-05'], ['2026-11-30', '2026-11-30'],
    ['113026', '2026-11-30'], ['11302026', '2026-11-30'], ['30-NOV-26', '2026-11-30'], ['05-Jan-2027', '2027-01-05'], ['12/31/99', '1999-12-31'],
  ])('%s → %s', (s, d) => expect(parseDate(s)).toBe(d));
  it('rejects impossible dates', () => {
    expect(parseDate('02/30/26')).toBeUndefined();
    expect(parseDate('13/01/26')).toBeUndefined();
    expect(parseDate('hello')).toBeUndefined();
  });
});

describe('fixed-width reports', () => {
  const report = [
    'ACME MOTORS              SCHEDULE OF ACCOUNTS           PAGE 1',
    'AS OF 11/30/26',
    '',
    'ACCT   CONTROL#    DATE      DESCRIPTION              BALANCE',
    '=============================================================',
    '205    21076       10/08/26  ANDERSON, WEI          50,665.31',
    '       21094       11/23/26  HALL, AISHA             1,228.31-',
    '       ----------------------------------------------------',
    'TOTAL ACCT 205                                      49,437.00',
    '',
    '\f',
    'ACME MOTORS              SCHEDULE OF ACCOUNTS           PAGE 2',
    'AS OF 11/30/26',
    '',
    'ACCT   CONTROL#    DATE      DESCRIPTION              BALANCE',
    '=============================================================',
    '231    N4100       09/01/26  SUMMIT LX              31,000.00',
    '*** END OF REPORT ***',
  ].join('\n');

  it('drops page headers, rules and totals and finds the columns', () => {
    const t = parseText(report);
    expect(t.format).toBe('fixed');
    expect(t.headers).toEqual(['ACCT', 'CONTROL#', 'DATE', 'DESCRIPTION', 'BALANCE']);
    expect(t.rows).toEqual([
      ['205', '21076', '10/08/26', 'ANDERSON, WEI', '50,665.31'],
      ['', '21094', '11/23/26', 'HALL, AISHA', '1,228.31-'],
      ['231', 'N4100', '09/01/26', 'SUMMIT LX', '31,000.00'],
    ]);
    expect(t.lines).toEqual([6, 7, 17]);
  });

  it('carries the account down on grouped reports and reads trailing minus', () => {
    const t = parseText(report);
    const ds = detectDataset(t.headers, 'schedules.txt');
    expect(ds.dataset).toBe('schedule');
    const n = normalize('schedule', t, autoMap('schedule', t.headers));
    const recs = n.records as SchedRec[];
    expect(recs.map((r) => [r.account, r.control, r.amount, r.date])).toEqual([
      ['205', '21076', 5066531, '2026-10-08'],
      ['205', '21094', -122831, '2026-11-23'],
      ['231', 'N4100', 3100000, '2026-09-01'],
    ]);
    expect(n.issues).toEqual([]);
  });

  it('explains when there are no column titles', () => {
    expect(() => parseText('12345 67890\n11111 22222\n')).toThrow(/column titles/);
  });
});

describe('delimited files', () => {
  it('handles quoted amounts with commas and a header repeated mid-file', () => {
    const csv = 'Acct #,Description,Ending Balance\r\n200,CASH,"1,000.00"\r\n300,"PAYABLES, TRADE","1,000.00-"\r\nAcct #,Description,Ending Balance\r\n,TOTAL,0.00\r\n';
    const t = parseText(csv);
    expect(t.format).toBe('csv');
    expect(t.rows).toEqual([['200', 'CASH', '1,000.00'], ['300', 'PAYABLES, TRADE', '1,000.00-']]);
    expect(detectDataset(t.headers, 'export.csv').dataset).toBe('tb');
    const n = normalize('tb', t, autoMap('tb', t.headers));
    expect((n.records as TbRec[]).map((r) => r.amount)).toEqual([100000, -100000]);
  });

  it('reads debit and credit columns as one signed amount', () => {
    const t = parseText('Post Date\tAcct\tJrnl\tRef#\tDebit\tCredit\n11/02/26\t200\t20\tA1\t10.00\t\n11/02/26\t205\t20\tA1\t\t10.00\n');
    expect(t.format).toBe('tsv');
    const m = autoMap('gl', t.headers);
    expect(m.amount).toBeNull();
    const n = normalize('gl', t, m);
    expect(n.records.map((r) => (r as { amount: number }).amount)).toEqual([1000, -1000]);
  });

  it('tells you which column is missing', () => {
    const t = parseText('Description,Balance\nCash,10.00\n');
    const n = normalize('tb', t, autoMap('tb', t.headers));
    expect(n.issues[0].message).toMatch(/Account/);
  });

  it('flags a bad amount with its line number', () => {
    const t = parseText('Acct,Balance\n200,10.00\n300,ten dollars\n');
    const n = normalize('tb', t, autoMap('tb', t.headers));
    expect(n.issues).toContainEqual({ level: 'error', line: 3, message: '"ten dollars" is not an amount.' });
  });
});

describe('departments', () => {
  it.each([['ADMIN', 'Admin'], ['SVC', 'Service'], ['NEW', 'New'], ['F&I', 'F&I'], ['body shop', 'Body Shop'], ['RENTAL', 'Rental'], ['', '']])('%s → %s', (a, b) => expect(readDepartment(a)).toBe(b));
});
