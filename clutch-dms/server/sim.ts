/**
 * Simulates a month-by-month franchise store so the practice store and the sample legacy
 * exports look like real books: deals, contracts in transit, floor plan, ROs, AP, payroll.
 * Deterministic (seeded) so tests and demos are repeatable.
 */
import type { AccountType } from './migrate/normalize.ts';
import type { EntryInput, LineInput } from './ledger/ledger.ts';

export interface ChartRow { number: string; name: string; type: AccountType; department: string; scheduled: boolean }

export const DEALER_CHART: ChartRow[] = [
  ['200', 'Cash in bank - operating', 'asset', 'Admin', false],
  ['202', 'Petty cash', 'asset', 'Admin', false],
  ['205', 'Contracts in transit', 'asset', 'F&I', true],
  ['220', 'Accounts receivable - customers', 'asset', 'Service', true],
  ['222', 'Warranty claims receivable', 'asset', 'Service', true],
  ['226', 'Factory receivable - incentives', 'asset', 'Admin', true],
  ['231', 'New vehicle inventory', 'asset', 'New', true],
  ['240', 'Used vehicle inventory', 'asset', 'Used', true],
  ['242', 'Parts inventory', 'asset', 'Parts', false],
  ['250', 'Prepaid expenses', 'asset', 'Admin', false],
  ['270', 'Furniture and equipment', 'asset', 'Admin', false],
  ['271', 'Accumulated depreciation', 'asset', 'Admin', false],
  ['300', 'Accounts payable - trade', 'liability', 'Admin', true],
  ['310', 'Floor plan notes payable - new', 'liability', 'New', true],
  ['311', 'Floor plan notes payable - used', 'liability', 'Used', true],
  ['320', 'Customer deposits', 'liability', 'Admin', true],
  ['330', 'Sales tax payable', 'liability', 'Admin', false],
  ['333', 'Payroll taxes payable', 'liability', 'Admin', false],
  ['335', 'Accrued technician pay', 'liability', 'Service', false],
  ['340', 'Trade-in payoffs payable', 'liability', 'Used', true],
  ['370', 'Capital stock', 'equity', 'Admin', false],
  ['380', 'Retained earnings', 'equity', 'Admin', false],
  ['400', 'Sales - new vehicles retail', 'sale', 'New', false],
  ['410', 'Sales - used vehicles retail', 'sale', 'Used', false],
  ['415', 'Sales - used vehicles wholesale', 'sale', 'Used', false],
  ['440', 'F&I income - finance reserve', 'sale', 'F&I', false],
  ['445', 'F&I income - service contracts', 'sale', 'F&I', false],
  ['460', 'Sales - customer pay labor', 'sale', 'Service', false],
  ['462', 'Sales - warranty labor', 'sale', 'Service', false],
  ['470', 'Sales - parts', 'sale', 'Parts', false],
  ['600', 'Cost - new vehicles retail', 'cogs', 'New', false],
  ['610', 'Cost - used vehicles retail', 'cogs', 'Used', false],
  ['615', 'Cost - used vehicles wholesale', 'cogs', 'Used', false],
  ['645', 'Cost - service contracts', 'cogs', 'F&I', false],
  ['660', 'Cost - customer pay labor', 'cogs', 'Service', false],
  ['662', 'Cost - warranty labor', 'cogs', 'Service', false],
  ['670', 'Cost - parts', 'cogs', 'Parts', false],
  ['010', 'Sales compensation - new', 'expense', 'New', false],
  ['011', 'Advertising - new', 'expense', 'New', false],
  ['012', 'Advertising - used', 'expense', 'Used', false],
  ['013', 'Floor plan interest', 'expense', 'New', false],
  ['020', 'Service policy adjustments', 'expense', 'Service', false],
  ['030', 'Office salaries', 'expense', 'Admin', false],
  ['031', 'Rent', 'expense', 'Admin', false],
  ['032', 'Utilities', 'expense', 'Admin', false],
  ['034', 'Depreciation', 'expense', 'Admin', false],
].map(([number, name, type, department, scheduled]) => ({ number, name, type, department, scheduled } as ChartRow));

export const VENDORS = [
  ['V1001', 'Lakeside Property Holdings LLC', '400 Commerce Pkwy', 'Springfield', 'IL', '62701', '217-555-0110', 'NET 1', '36-1234567', false],
  ['V1002', 'Prairie Power & Light', 'PO Box 3100', 'Springfield', 'IL', '62705', '800-555-0123', 'NET 15', '', false],
  ['V1003', 'Midstate Parts Distributors', '18 Industrial Dr', 'Decatur', 'IL', '62521', '217-555-0187', 'NET 30', '37-7654321', false],
  ['V1004', 'Brightline Media Group', '77 Main St Ste 4', 'Champaign', 'IL', '61820', '217-555-0144', 'NET 30', '', false],
  ['V1005', 'Dan Ortiz Detailing', '1203 Oak Ln', 'Springfield', 'IL', '62704', '217-555-0199', 'NET 10', '123-45-6789', true],
  ['V1006', 'Capitol Auto Auction', '5000 Auction Rd', 'Springfield', 'IL', '62707', '217-555-0160', 'NET 1', '37-1112223', false],
] as const;

const FIRST = ['James', 'Maria', 'Robert', 'Linda', 'Michael', 'Patricia', 'David', 'Jennifer', 'Carlos', 'Aisha', 'Kevin', 'Nancy', 'Brian', 'Tasha', 'Wei', 'Olga', 'Sam', 'Grace'];
const LAST = ['Johnson', 'Garcia', 'Miller', 'Davis', 'Rodriguez', 'Wilson', 'Anderson', 'Thomas', 'Nguyen', 'Patel', 'Brown', 'Lee', 'Walker', 'Hall', 'Young', 'King'];
const MODELS = ['Summit LX', 'Summit EX', 'Ridgeline 4x4', 'Metro Hybrid', 'Pioneer SUV', 'Pioneer XL', 'Coast Sedan'];

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Customer { number: string; name: string; address: string; city: string; state: string; zip: string; phone: string; email: string }

export interface SimResult { entries: EntryInput[]; customers: Customer[] }

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const round = (n: number) => Math.round(n);

/**
 * Builds an opening entry on `start - 1 day` then months of activity through `end` (inclusive).
 */
export function simulate(opts: { seed: number; startYear: number; startMonth: number; end: string; scale?: number }): SimResult {
  const r = rng(opts.seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const between = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const entries: EntryInput[] = [];
  const customers: Customer[] = [];
  const scale = opts.scale ?? 1;

  let stockSeq = 4100, usedSeq = 7100, dealSeq = 21000, roSeq = 50100, custSeq = 30100, invSeq = 8800, chkSeq = 10450;
  const newInv = new Map<string, number>(); // stock -> cost
  const usedInv = new Map<string, number>();
  const cit = new Map<string, number>(); // deal -> amount
  const ar = new Map<string, number>(); // customer -> amount
  const ap = new Map<string, number>(); // vendor -> amount
  let techPay = 0;
  let taxesDue = 0;
  let reserveDue = 0;
  let reserveThisMonth = 0;
  const warr = new Map<string, number>();

  const newCustomer = (): Customer => {
    const c: Customer = {
      number: String(custSeq++), name: `${pick(LAST).toUpperCase()}, ${pick(FIRST).toUpperCase()}`,
      address: `${between(100, 9999)} ${pick(['Maple', 'Cedar', 'Lincoln', 'Washington', 'Park', 'Lake'])} ${pick(['St', 'Ave', 'Dr', 'Ct'])}`,
      city: pick(['Springfield', 'Chatham', 'Rochester', 'Sherman', 'Riverton']), state: 'IL', zip: pick(['62701', '62704', '62629', '62561', '62684']),
      phone: `217-555-${String(between(1000, 9999))}`, email: '',
    };
    c.email = `${c.name.split(', ')[1].toLowerCase()}.${c.name.split(', ')[0].toLowerCase()}@example.com`;
    customers.push(c);
    return c;
  };

  // Opening position the day before the first month.
  const openDate = (() => { const d = new Date(Date.UTC(opts.startYear, opts.startMonth - 1, 0)); return d.toISOString().slice(0, 10); })();
  const open: LineInput[] = [];
  for (let i = 0; i < 14; i++) { const s = `N${stockSeq++}`; const c = between(31000, 58000) * 100; newInv.set(s, c); open.push({ account: '231', control: s, memo: pick(MODELS), amount: c }, { account: '310', control: s, memo: 'Floor plan', amount: -c }); }
  for (let i = 0; i < 9; i++) { const s = `U${usedSeq++}`; const c = between(9000, 26000) * 100; usedInv.set(s, c); open.push({ account: '240', control: s, memo: `Used ${pick(MODELS)}`, amount: c }, { account: '311', control: s, memo: 'Floor plan', amount: -c }); }
  for (let i = 0; i < 3; i++) { const d = String(dealSeq++); const a = between(18000, 42000) * 100; cit.set(d, a); open.push({ account: '205', control: d, memo: 'Contract in transit', amount: a }); }
  for (let i = 0; i < 4; i++) { const c = newCustomer(); const a = between(150, 1900) * 100; ar.set(c.number, a); open.push({ account: '220', control: c.number, memo: `RO ${roSeq++}`, amount: a }); }
  ap.set('V1003', 1843722); open.push({ account: '300', control: 'V1003', memo: 'Parts invoices', amount: -1843722 });
  open.push({ account: '242', amount: 41256018 });
  open.push({ account: '270', amount: 18500000 }, { account: '271', amount: -6125000 }, { account: '250', amount: 1260000 }, { account: '202', amount: 50000 });
  open.push({ account: '370', amount: -25000000 });
  const sumOpen = open.reduce((s, l) => s + l.amount, 0);
  // Cash makes the remainder sensible; retained earnings closes it.
  open.push({ account: '200', amount: 61234517 });
  open.push({ account: '380', amount: -(sumOpen + 61234517) });
  entries.push({ journal: 'CNV', date: openDate, reference: 'OPEN', description: 'Opening balances', lines: open });

  const endDate = opts.end;
  let y = opts.startYear, m = opts.startMonth;
  while (iso(y, m, 1) <= endDate) {
    const last = daysIn(y, m);
    const day = (d: number) => { const dt = iso(y, m, Math.min(d, last)); return dt; };
    const inRange = (dt: string) => dt <= endDate;

    // Vehicle purchases (new from factory, floored).
    for (let i = 0; i < round(11 * scale); i++) {
      const dt = day(between(1, last)); if (!inRange(dt)) continue;
      const s = `N${stockSeq++}`; const c = between(31000, 58000) * 100; newInv.set(s, c);
      entries.push({ journal: 'PJ', date: dt, reference: `INV${invSeq++}`, description: `Factory invoice ${pick(MODELS)}`, lines: [
        { account: '231', control: s, memo: pick(MODELS), amount: c }, { account: '310', control: s, memo: 'Floor plan', amount: -c }] });
    }
    // New retail deals.
    for (let i = 0; i < round(10 * scale); i++) {
      const dt = day(between(2, last)); if (!inRange(dt)) continue;
      const stock = [...newInv.keys()][0]; if (!stock) break;
      const cost = newInv.get(stock)!; newInv.delete(stock);
      const price = cost + between(1800, 4800) * 100;
      const tax = round(price * 0.0625);
      const reserve = between(300, 1400) * 100;
      const deal = String(dealSeq++); const cust = newCustomer();
      const contract = price + tax;
      cit.set(deal, contract);
      entries.push({ journal: 'SJ', date: dt, reference: deal, description: `New retail ${cust.name}`, lines: [
        { account: '205', control: deal, memo: cust.name, amount: contract },
        { account: '400', control: stock, memo: cust.name, amount: -price },
        { account: '330', memo: 'Sales tax', amount: -tax },
        { account: '600', control: stock, memo: cust.name, amount: cost },
        { account: '231', control: stock, memo: 'Sold', amount: -cost },
        { account: '226', control: 'RESERVE', memo: `Reserve ${deal}`, amount: reserve },
        { account: '440', control: deal, memo: 'Finance reserve', amount: -reserve },
      ] });
      reserveThisMonth += reserve;
      // Pay off floor plan when sold.
      entries.push({ journal: 'CD', date: dt, reference: `FP${stock}`, description: `Floor plan payoff ${stock}`, lines: [
        { account: '310', control: stock, memo: 'Payoff', amount: cost }, { account: '200', memo: 'Floor plan payoff', amount: -cost }] });
    }
    // Used deals with trade-ins.
    for (let i = 0; i < round(7 * scale); i++) {
      const dt = day(between(2, last)); if (!inRange(dt)) continue;
      const stock = [...usedInv.keys()][0]; if (!stock) break;
      const cost = usedInv.get(stock)!; usedInv.delete(stock);
      const price = cost + between(2800, 6000) * 100; const tax = round(price * 0.0625);
      const deal = String(dealSeq++); const cust = newCustomer();
      const contract = price + tax; cit.set(deal, contract);
      const vsc = r() < 0.5 ? between(900, 2400) * 100 : 0;
      const lines: LineInput[] = [
        { account: '205', control: deal, memo: cust.name, amount: contract + vsc },
        { account: '410', control: stock, memo: cust.name, amount: -price },
        { account: '330', memo: 'Sales tax', amount: -tax },
        { account: '610', control: stock, memo: cust.name, amount: cost },
        { account: '240', control: stock, memo: 'Sold', amount: -cost },
      ];
      if (vsc) lines.push({ account: '445', control: deal, memo: 'Service contract', amount: -vsc }, { account: '645', control: deal, memo: 'Service contract cost', amount: round(vsc * 0.45) }, { account: '300', control: 'V1001', memo: 'Contract cost payable', amount: -round(vsc * 0.45) });
      if (vsc) ap.set('V1001', (ap.get('V1001') ?? 0) + round(vsc * 0.45));
      cit.set(deal, contract + vsc);
      entries.push({ journal: 'SJ', date: dt, reference: deal, description: `Used retail ${cust.name}`, lines });
      entries.push({ journal: 'CD', date: dt, reference: `FP${stock}`, description: `Floor plan payoff ${stock}`, lines: [
        { account: '311', control: stock, memo: 'Payoff', amount: cost }, { account: '200', memo: 'Floor plan payoff', amount: -cost }] });
      // Trade-in comes into used inventory.
      const ts = `U${usedSeq++}`; const tc = between(8000, 22000) * 100; usedInv.set(ts, tc);
      entries.push({ journal: 'PJ', date: dt, reference: deal, description: `Trade-in on deal ${deal}`, lines: [
        { account: '240', control: ts, memo: 'Trade-in', amount: tc }, { account: '311', control: ts, memo: 'Floor plan', amount: -tc }] });
    }
    // Lenders fund most contracts within ~10 days; a few stay out longer.
    for (const [deal, amt] of [...cit.entries()]) {
      if (r() < 0.25) continue;
      const dt = day(between(10, last)); if (!inRange(dt)) continue;
      entries.push({ journal: 'CR', date: dt, reference: `F${deal}`, description: `Lender funding deal ${deal}`, lines: [
        { account: '200', memo: 'Funding', amount: amt }, { account: '205', control: deal, memo: 'Funded', amount: -amt }] });
      cit.delete(deal);
    }
    // Service and parts ROs.
    for (let i = 0; i < round(70 * scale); i++) {
      const dt = day(between(1, last)); if (!inRange(dt)) continue;
      const ro = String(roSeq++);
      const warranty = r() < 0.2;
      const labor = between(90, 1400) * 100; const parts = between(20, 900) * 100;
      const laborCost = round(labor * 0.32); const partsCost = round(parts * 0.62);
      if (warranty) {
        entries.push({ journal: 'SJ', date: dt, reference: ro, description: `Warranty RO ${ro}`, lines: [
          { account: '222', control: ro, memo: 'Warranty claim', amount: labor + parts },
          { account: '462', memo: `RO ${ro}`, amount: -labor }, { account: '470', memo: `RO ${ro}`, amount: -parts },
          { account: '662', memo: `RO ${ro}`, amount: laborCost }, { account: '670', memo: `RO ${ro}`, amount: partsCost },
          { account: '242', memo: `RO ${ro}`, amount: -partsCost }, { account: '335', memo: 'Tech pay', amount: -laborCost }] });
        techPay += laborCost;
        warr.set(ro, labor + parts);
      } else {
        const charge = r() < 0.35;
        const cust = charge ? newCustomer() : null;
        const tax = round(parts * 0.0625);
        entries.push({ journal: 'SJ', date: dt, reference: ro, description: `Customer pay RO ${ro}${cust ? ' ' + cust.name : ''}`, lines: [
          cust ? { account: '220', control: cust.number, memo: `RO ${ro}`, amount: labor + parts + tax } : { account: '200', memo: `RO ${ro} paid`, amount: labor + parts + tax },
          { account: '460', memo: `RO ${ro}`, amount: -labor }, { account: '470', memo: `RO ${ro}`, amount: -parts }, { account: '330', memo: 'Sales tax', amount: -tax },
          { account: '660', memo: `RO ${ro}`, amount: laborCost }, { account: '670', memo: `RO ${ro}`, amount: partsCost },
          { account: '242', memo: `RO ${ro}`, amount: -partsCost }, { account: '335', memo: 'Tech pay', amount: -laborCost }] });
        techPay += laborCost;
        if (cust) ar.set(cust.number, labor + parts + tax);
      }
    }
    // Customers pay most charge ROs.
    for (const [cust, amt] of [...ar.entries()]) {
      if (r() < 0.3) continue;
      const dt = day(between(5, last)); if (!inRange(dt)) continue;
      entries.push({ journal: 'CR', date: dt, reference: `CK${between(1000, 9999)}`, description: `Payment customer ${cust}`, lines: [
        { account: '200', memo: 'Customer payment', amount: amt }, { account: '220', control: cust, memo: 'Payment', amount: -amt }] });
      ar.delete(cust);
    }
    // Lenders pay last month's finance reserve on the 15th.
    if (reserveDue && inRange(day(15))) {
      entries.push({ journal: 'CR', date: day(15), reference: `RSV${y}${m}`, description: 'Finance reserve received', lines: [
        { account: '200', memo: 'Reserve check', amount: reserveDue }, { account: '226', control: 'RESERVE', memo: 'Reserve received', amount: -reserveDue }] });
      reserveDue = 0;
    }
    // The factory pays most warranty claims written before the 20th.
    const wDay = day(20);
    if (inRange(wDay)) {
      for (const [ro, amt] of [...warr.entries()]) {
        if (r() < 0.2) continue;
        entries.push({ journal: 'CR', date: wDay, reference: `WC${ro}`, description: `Factory warranty credit RO ${ro}`, lines: [
          { account: '200', memo: 'Warranty credit', amount: amt }, { account: '222', control: ro, memo: 'Paid', amount: -amt }] });
        warr.delete(ro);
      }
    }
    // Deposit last month's payroll taxes.
    if (taxesDue && inRange(day(5))) {
      entries.push({ journal: 'CD', date: day(5), reference: `941-${y}${m}`, description: 'Payroll tax deposit', lines: [
        { account: '333', memo: 'Tax deposit', amount: taxesDue }, { account: '200', memo: 'EFTPS', amount: -taxesDue }] });
      taxesDue = 0;
    }
    // Parts purchases on account.
    for (let i = 0; i < round(3 * scale); i++) {
      const dt = day(between(1, last)); if (!inRange(dt)) continue;
      const a = between(2500, 9500) * 100;
      entries.push({ journal: 'PJ', date: dt, reference: `P${invSeq++}`, description: 'Parts stock order', lines: [
        { account: '242', memo: 'Stock order', amount: a }, { account: '300', control: 'V1003', memo: 'Midstate Parts', amount: -a }] });
      ap.set('V1003', (ap.get('V1003') ?? 0) + a);
    }
    // Monthly bills.
    const bill = (dt: string, vendor: string, acct: string, amt: number, memo: string) => {
      if (!inRange(dt)) return;
      entries.push({ journal: 'PJ', date: dt, reference: `B${invSeq++}`, description: memo, lines: [
        { account: acct, memo, amount: amt }, { account: '300', control: vendor, memo, amount: -amt }] });
      ap.set(vendor, (ap.get(vendor) ?? 0) + amt);
    };
    bill(day(1), 'V1001', '031', 2850000, 'Rent');
    bill(day(8), 'V1002', '032', between(4200, 6100) * 100, 'Electric and gas');
    bill(day(12), 'V1004', '011', between(9000, 16000) * 100, 'Digital advertising - new');
    bill(day(12), 'V1004', '012', between(4000, 8000) * 100, 'Digital advertising - used');
    bill(day(20), 'V1005', '020', between(600, 1800) * 100, 'Detail and recon');
    // Pay vendors (leave the newest bills open).
    const payDay = day(25);
    if (inRange(payDay)) {
      for (const [v, amt] of [...ap.entries()]) {
        if (v === 'V1003' && r() < 0.5) continue;
        const pay = v === 'V1003' ? round(amt * 0.7) : amt;
        if (pay <= 0) continue;
        entries.push({ journal: 'CD', date: payDay, reference: `CHK${chkSeq++}`, description: `Check to ${v}`, lines: [
          { account: '300', control: v, memo: 'Payment', amount: pay }, { account: '200', memo: `Check ${chkSeq - 1}`, amount: -pay }] });
        ap.set(v, amt - pay);
        if (amt - pay === 0) ap.delete(v);
      }
    }
    // Payroll twice a month.
    for (const d of [15, last]) {
      const dt = day(d); if (!inRange(dt)) continue;
      const office = between(8000, 9500) * 100; const sales = between(14000, 19000) * 100;
      const accrued = techPay; techPay = 0;
      const taxes = round((office + sales + accrued) * 0.0765);
      taxesDue += taxes;
      entries.push({ journal: 'PR', date: dt, reference: `PR${dt.replace(/-/g, '')}`, description: 'Payroll', lines: [
        { account: '030', memo: 'Office salaries', amount: office }, { account: '010', memo: 'Sales commissions', amount: sales },
        { account: '335', memo: 'Tech pay cleared', amount: accrued },
        { account: '333', memo: 'Payroll taxes withheld', amount: -taxes },
        { account: '200', memo: 'Net pay', amount: -(office + sales + accrued - taxes) }].filter((l) => l.amount !== 0) });
    }
    // Month end: floor plan interest, depreciation.
    const me = day(last);
    if (inRange(me)) {
      entries.push({ journal: 'GJ', date: me, reference: `ME${me.slice(0, 7)}`, description: 'Floor plan interest', lines: [
        { account: '013', memo: 'Floor plan interest', amount: between(5200, 7800) * 100 }, { account: '200', memo: 'Bank draft', amount: 0 }] });
      const fp = entries[entries.length - 1]; fp.lines[1].amount = -fp.lines[0].amount;
      entries.push({ journal: 'GJ', date: me, reference: `DEP${me.slice(0, 7)}`, description: 'Monthly depreciation', lines: [
        { account: '034', memo: 'Depreciation', amount: 308333 }, { account: '271', memo: 'Depreciation', amount: -308333 }] });
    }
    reserveDue += reserveThisMonth; reserveThisMonth = 0;
    m++; if (m > 12) { m = 1; y++; }
  }
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { entries, customers };
}
