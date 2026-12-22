/**
 * What each legacy file contains, and the column titles old systems use for each field.
 * Matching ignores case, spaces and punctuation ("Acct #" == "ACCT#" == "acct").
 */

export type Dataset = 'coa' | 'tb' | 'schedule' | 'gl' | 'vendors' | 'customers';

export interface FieldDef {
  key: string;
  label: string;
  required?: boolean;
  kind: 'text' | 'amount' | 'date' | 'flag';
  synonyms: string[];
  /** Blank cells repeat the value from the row above (grouped reports print it once). */
  carryDown?: boolean;
}

export interface Profile {
  dataset: Dataset;
  name: string;
  why: string;
  requiredForGoLive: boolean;
  fileHints: RegExp;
  /** At least one of these groups must be mapped. */
  amountMode?: 'signed-or-drcr';
  fields: FieldDef[];
}

const ACCOUNT = ['acct', 'account', 'accountnumber', 'accountno', 'acctno', 'acctnumber', 'acct#', 'glaccount', 'glacct', 'gl#', 'accountnum', 'glaccountnumber'];
const DESC = ['description', 'desc', 'accountdescription', 'acctdesc', 'accountname', 'acctname', 'title', 'accounttitle'];
const CONTROL = ['control', 'controlnumber', 'controlno', 'control#', 'cntl', 'cntl#', 'ctl', 'ctl#', 'ctrl', 'ctrlno', 'cont', 'contno', 'stock', 'stock#', 'stocknumber', 'stockno', 'controlnum'];
const DATE = ['date', 'postdate', 'postingdate', 'transdate', 'transactiondate', 'accountingdate', 'jedate', 'entrydate', 'docdate', 'trandate', 'acctgdate', 'invdate', 'invoicedate'];
const REF = ['ref', 'reference', 'ref#', 'refno', 'refnumber', 'refer', 'document', 'doc', 'doc#', 'docnumber', 'docno', 'invoice', 'invoice#', 'invoiceno', 'check', 'check#', 'checkno'];
const AMOUNT = ['amount', 'amt', 'netamount', 'transamount', 'postingamount', 'amountdue', 'balance', 'openamount', 'openbalance', 'remaining'];
const DEBIT = ['debit', 'debits', 'dr', 'debitamount', 'debitamt'];
const CREDIT = ['credit', 'credits', 'cr', 'creditamount', 'creditamt'];
const MEMO = ['description', 'desc', 'memo', 'explanation', 'comment', 'comments', 'name', 'detail', 'narrative', 'linedescription'];

const amountFields = (balanceWords: string[]): FieldDef[] => [
  { key: 'amount', label: 'Amount (signed)', kind: 'amount', synonyms: balanceWords },
  { key: 'debit', label: 'Debit', kind: 'amount', synonyms: DEBIT },
  { key: 'credit', label: 'Credit', kind: 'amount', synonyms: CREDIT },
];

export const PROFILES: Profile[] = [
  {
    dataset: 'coa',
    name: 'Chart of accounts',
    why: 'Your account numbers, names and which accounts carry a schedule.',
    requiredForGoLive: true,
    fileHints: /coa|chart|accounts?[-_ ]?(list|master)|glmaster/i,
    fields: [
      { key: 'account', label: 'Account', required: true, kind: 'text', synonyms: ACCOUNT },
      { key: 'description', label: 'Description', required: true, kind: 'text', synonyms: DESC.concat(['name']) },
      { key: 'type', label: 'Type', kind: 'text', synonyms: ['type', 'accttype', 'accounttype', 'class', 'acctclass', 'category', 'typ'] },
      { key: 'department', label: 'Department', kind: 'text', synonyms: ['dept', 'department', 'deptcode', 'dpt', 'departmentcode', 'dept#'] },
      { key: 'scheduled', label: 'Schedule', kind: 'flag', synonyms: ['schedule', 'sched', 'sched#', 'schedno', 'schedulenumber', 'controltype', 'ctltype', 'cntltype', 'scheduled', 'schedtype'] },
    ],
  },
  {
    dataset: 'tb',
    name: 'Trial balance at cutover',
    why: 'The balance of every account on the cutover date. This is what your books open with.',
    requiredForGoLive: true,
    fileHints: /trial|(^|[^a-z])tb([^a-z]|$)|balances?/i,
    amountMode: 'signed-or-drcr',
    fields: [
      { key: 'account', label: 'Account', required: true, kind: 'text', synonyms: ACCOUNT },
      { key: 'description', label: 'Description', kind: 'text', synonyms: DESC },
      ...amountFields(['balance', 'endingbalance', 'endbal', 'endbalance', 'currentbalance', 'curbal', 'closingbalance', 'ytdbalance', 'amount', 'bal', 'netbalance', 'monthend', 'eombalance']),
    ],
  },
  {
    dataset: 'schedule',
    name: 'Schedules (open items)',
    why: 'What makes up each scheduled account, by control number. Lets us prove each schedule ties to the GL.',
    requiredForGoLive: false,
    fileHints: /sched|open[-_ ]?items?|controls?/i,
    amountMode: 'signed-or-drcr',
    fields: [
      { key: 'account', label: 'Account', required: true, kind: 'text', synonyms: ACCOUNT, carryDown: true },
      { key: 'control', label: 'Control #', required: true, kind: 'text', synonyms: CONTROL },
      { key: 'date', label: 'Date', kind: 'date', synonyms: DATE.concat(['age', 'oldest']) },
      { key: 'reference', label: 'Reference', kind: 'text', synonyms: REF },
      { key: 'description', label: 'Description', kind: 'text', synonyms: MEMO },
      ...amountFields(AMOUNT),
    ],
  },
  {
    dataset: 'gl',
    name: 'GL detail (history)',
    why: 'Past entries, so you can still look things up after the switch without the old system.',
    requiredForGoLive: false,
    fileHints: /gl[-_ ]?(detail|hist|trans)|history|journal|transactions?|detail/i,
    amountMode: 'signed-or-drcr',
    fields: [
      { key: 'date', label: 'Date', required: true, kind: 'date', synonyms: DATE },
      { key: 'account', label: 'Account', required: true, kind: 'text', synonyms: ACCOUNT, carryDown: true },
      { key: 'journal', label: 'Journal', kind: 'text', synonyms: ['jrnl', 'journal', 'jnl', 'journalnumber', 'journalno', 'jrnl#', 'jrnlno', 'source', 'jrnlcode', 'journalcode', 'jrl', 'jour'] },
      { key: 'reference', label: 'Reference', kind: 'text', synonyms: REF },
      { key: 'control', label: 'Control #', kind: 'text', synonyms: CONTROL },
      { key: 'description', label: 'Description', kind: 'text', synonyms: MEMO },
      ...amountFields(['amount', 'amt', 'netamount', 'transamount', 'postingamount']),
    ],
  },
  {
    dataset: 'vendors',
    name: 'Vendors',
    why: 'Who you pay, with addresses, terms and 1099 status.',
    requiredForGoLive: false,
    fileHints: /vendor|supplier|payee|ap[-_ ]?master/i,
    fields: [
      { key: 'number', label: 'Vendor #', required: true, kind: 'text', synonyms: ['vendor', 'vendornumber', 'vendorno', 'vendor#', 'vend', 'vend#', 'vendorid', 'vendid', 'number', 'no', 'id', 'vendnum'] },
      { key: 'name', label: 'Name', required: true, kind: 'text', synonyms: ['name', 'vendorname', 'vendname', 'payee', 'payeename'] },
      { key: 'address', label: 'Address', kind: 'text', synonyms: ['address', 'address1', 'street', 'addr', 'addr1'] },
      { key: 'city', label: 'City', kind: 'text', synonyms: ['city'] },
      { key: 'state', label: 'State', kind: 'text', synonyms: ['state', 'st'] },
      { key: 'zip', label: 'ZIP', kind: 'text', synonyms: ['zip', 'zipcode', 'postal', 'postalcode'] },
      { key: 'phone', label: 'Phone', kind: 'text', synonyms: ['phone', 'phonenumber', 'telephone', 'tel'] },
      { key: 'terms', label: 'Terms', kind: 'text', synonyms: ['terms', 'payterms', 'paymentterms'] },
      { key: 'taxId', label: 'Tax ID', kind: 'text', synonyms: ['taxid', 'fein', 'ein', 'ssn', 'tin', 'federalid', 'fedid', 'taxidnumber'] },
      { key: 'is1099', label: '1099', kind: 'flag', synonyms: ['1099', '1099flag', 'is1099', '1099vendor', 'form1099'] },
    ],
  },
  {
    dataset: 'customers',
    name: 'Customers',
    why: 'Customer numbers used as control numbers on receivables.',
    requiredForGoLive: false,
    fileHints: /customer|cust|buyer|client/i,
    fields: [
      { key: 'number', label: 'Customer #', required: true, kind: 'text', synonyms: ['customer', 'customernumber', 'customerno', 'customer#', 'cust', 'cust#', 'custno', 'custnumber', 'customerid', 'custid', 'number', 'no', 'id'] },
      { key: 'name', label: 'Name', required: true, kind: 'text', synonyms: ['name', 'customername', 'custname', 'fullname'] },
      { key: 'address', label: 'Address', kind: 'text', synonyms: ['address', 'address1', 'street', 'addr', 'addr1'] },
      { key: 'city', label: 'City', kind: 'text', synonyms: ['city'] },
      { key: 'state', label: 'State', kind: 'text', synonyms: ['state', 'st'] },
      { key: 'zip', label: 'ZIP', kind: 'text', synonyms: ['zip', 'zipcode', 'postal', 'postalcode'] },
      { key: 'phone', label: 'Phone', kind: 'text', synonyms: ['phone', 'phonenumber', 'telephone', 'tel', 'homephone', 'cellphone'] },
      { key: 'email', label: 'Email', kind: 'text', synonyms: ['email', 'emailaddress', 'e-mail'] },
    ],
  },
];

export function profileFor(dataset: Dataset): Profile {
  const p = PROFILES.find((x) => x.dataset === dataset);
  if (!p) throw new Error(`Unknown file type ${dataset}`);
  return p;
}

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#]/g, '');
const normLoose = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

let headerWords: Set<string> | null = null;
export function allHeaderWords(): Set<string> {
  if (!headerWords) {
    headerWords = new Set();
    for (const p of PROFILES) for (const f of p.fields) for (const s of f.synonyms) headerWords.add(normLoose(s));
  }
  return headerWords;
}

function scoreHeader(header: string, f: FieldDef): number {
  const h = norm(header);
  const hl = normLoose(header);
  if (!hl) return 0;
  let best = 0;
  for (const syn of f.synonyms) {
    const s = norm(syn);
    const sl = normLoose(syn);
    if (h === s) best = Math.max(best, 10);
    else if (hl === sl) best = Math.max(best, 9);
    else if (sl.length >= 3 && hl.startsWith(sl)) best = Math.max(best, 5);
    else if (sl.length >= 4 && hl.includes(sl)) best = Math.max(best, 4);
  }
  return best;
}

export type Mapping = Record<string, number | null>;

/** Matches each field to a column index, best score first, each column used once. */
export function autoMap(dataset: Dataset, headers: string[]): Mapping {
  const profile = profileFor(dataset);
  const cands: { field: string; col: number; score: number }[] = [];
  for (const f of profile.fields) {
    headers.forEach((h, col) => {
      const score = scoreHeader(h, f) + (f.required ? 0.5 : 0);
      if (score >= 4) cands.push({ field: f.key, col, score });
    });
  }
  cands.sort((a, b) => b.score - a.score);
  const mapping: Mapping = Object.fromEntries(profile.fields.map((f) => [f.key, null]));
  const used = new Set<number>();
  for (const c of cands) {
    if (mapping[c.field] != null || used.has(c.col)) continue;
    mapping[c.field] = c.col;
    used.add(c.col);
  }
  // A signed amount and debit/credit columns are alternatives: prefer debit/credit when both exist.
  if (profile.amountMode && mapping.debit != null && mapping.credit != null && mapping.amount != null) {
    mapping.amount = null;
  }
  return mapping;
}

/** Guesses which kind of file this is from its columns and its name. */
export function detectDataset(headers: string[], filename = ''): { dataset: Dataset; confidence: number } {
  const scores = PROFILES.map((p) => {
    const m = autoMap(p.dataset, headers);
    let s = 0;
    for (const f of p.fields) {
      if (m[f.key] == null) { if (f.required) s -= 6; continue; }
      s += f.required ? 4 : 2;
    }
    if (p.fileHints.test(filename)) s += 8;
    // Distinctive shapes.
    const hasDate = m.date != null;
    const hasControl = m.control != null;
    if (p.dataset === 'tb' && (hasDate || hasControl)) s -= 4;
    if (p.dataset === 'coa' && (m.type != null || m.scheduled != null)) s += 3;
    if (p.dataset === 'coa' && headers.some((h) => /bal|amount|debit|credit/i.test(h))) s -= 5;
    if (p.dataset === 'gl' && m.journal != null) s += 4;
    if (p.dataset === 'schedule' && hasControl && m.journal == null) s += 2;
    return { dataset: p.dataset, s };
  });
  scores.sort((a, b) => b.s - a.s);
  const [top, next] = scores;
  return { dataset: top.dataset, confidence: Math.max(0, Math.min(1, (top.s - (next?.s ?? 0)) / 10)) };
}
