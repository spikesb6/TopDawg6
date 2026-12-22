/**
 * "Old way → new way": what the office used to do in the legacy DMS and where it lives in Clutch.
 * `terms` are words people actually type; the command bar searches them too.
 */
export interface GlossaryItem {
  id: string;
  task: string;
  terms: string[];
  oldWay: string;
  newWay: string;
  route: string;
  keys?: string;
}

export const GLOSSARY: GlossaryItem[] = [
  {
    id: 'je', task: 'Post a journal entry',
    terms: ['je', 'journal entry', 'general journal', 'post', 'gj', 'manual entry', 'adjusting entry', 'aje'],
    oldWay: 'Opened the journal entry screen, picked the journal number, keyed each line, then accepted and updated.',
    newWay: 'Journal entry. Same journals, same account numbers, same control numbers. Enter moves forward, "=" fills the balancing amount, Ctrl+Enter posts.',
    route: 'je', keys: 'G then J',
  },
  {
    id: 'inquiry', task: 'Look up an account (account inquiry)',
    terms: ['account inquiry', 'gl inquiry', 'inquiry', 'account detail', 'gl detail', 'lookup', 'what hit this account'],
    oldWay: 'Account inquiry by account number and month, paging through detail.',
    newWay: 'GL inquiry. Type the account number anywhere in the command bar (Ctrl+K) to jump straight to it. Shows beginning balance, every line with a running balance, and your old system\'s history underneath.',
    route: 'gl', keys: 'Ctrl+K, type the account number',
  },
  {
    id: 'schedule', task: 'Pull a schedule',
    terms: ['schedule', 'schedules', 'sched', 'control', 'control number', 'open items', 'aging', 'cit', 'contracts in transit', 'inventory schedule', 'floor plan'],
    oldWay: 'Ran a schedule by schedule number and printed it to check it against the GL.',
    newWay: 'Schedules. Every scheduled account with its balance; open one to see items by control number with aging. The schedule-to-GL difference is shown at the top so you never have to tie it out by hand.',
    route: 'schedules', keys: 'G then S',
  },
  {
    id: 'tb', task: 'Run a trial balance',
    terms: ['trial balance', 'tb', 'balances', 'gl balances'],
    oldWay: 'Ran the trial balance report for the month.',
    newWay: 'Trial balance, as of any date. Click an account to drill into it. Export to Excel with one click.',
    route: 'tb', keys: 'G then T',
  },
  {
    id: 'fs', task: 'Financial statement',
    terms: ['financial statement', 'fin stmt', 'statement', 'p&l', 'income statement', 'balance sheet', 'doc', 'dealer statement'],
    oldWay: 'Printed the departmental financial statement at month end.',
    newWay: 'Financial statement by department (new, used, F&I, service, parts, body shop) with gross and net, plus a balance sheet summary.',
    route: 'fs', keys: 'G then F',
  },
  {
    id: 'daily', task: 'Review the day\'s postings (daily doc)',
    terms: ['daily doc', 'daily', 'journal listing', 'postings', 'audit', 'what was posted today', 'entries'],
    oldWay: 'Printed the day\'s journal postings to review before filing.',
    newWay: 'Entries. Filter by date and journal; every entry shows who posted it and when. Posted entries are never edited, only reversed, so the trail is always complete.',
    route: 'entries', keys: 'G then E',
  },
  {
    id: 'reverse', task: 'Fix a posting mistake',
    terms: ['reverse', 'reversal', 'void', 'correct', 'undo', 'mistake', 'back out'],
    oldWay: 'Keyed a reversing entry by hand, line by line.',
    newWay: 'Open the entry and click Reverse. Clutch posts the exact opposite entry and links the two.',
    route: 'entries',
  },
  {
    id: 'close', task: 'Close the month (end of month)',
    terms: ['month end', 'end of month', 'eom', 'close', 'close month', 'period', 'lock'],
    oldWay: 'Ran the end-of-month process after the statement was final.',
    newWay: 'Month end. Close a month to lock it; nobody can post into a closed month. A controller can reopen it if needed.',
    route: 'periods', keys: 'G then M',
  },
  {
    id: 'coa', task: 'Add or change an account',
    terms: ['chart', 'chart of accounts', 'coa', 'new account', 'account setup', 'account maintenance'],
    oldWay: 'Account maintenance screen.',
    newWay: 'Chart of accounts. Your old account numbers came over as they were. Mark an account "scheduled" to require control numbers on it.',
    route: 'coa', keys: 'G then C',
  },
  {
    id: 'history', task: 'Look up last year\'s entries',
    terms: ['history', 'last year', 'old entries', 'prior year', 'archive', 'legacy', 'before the switch'],
    oldWay: 'Kept paying for read-only access to the old system, or dug through printed reports.',
    newWay: 'GL inquiry shows your old system\'s history right under current activity, for any date range. Nothing to keep paying for.',
    route: 'gl',
  },
  {
    id: 'vendors', task: 'Find a vendor',
    terms: ['vendor', 'vendors', 'payee', 'ap', 'accounts payable', '1099'],
    oldWay: 'Vendor maintenance / vendor inquiry.',
    newWay: 'Vendors. Your vendor numbers, terms and 1099 flags came over. Vendor numbers are the control numbers on accounts payable.',
    route: 'vendors',
  },
  {
    id: 'customers', task: 'Find a customer',
    terms: ['customer', 'customers', 'ar', 'receivable', 'accounts receivable'],
    oldWay: 'Customer inquiry.',
    newWay: 'Customers. Customer numbers are the control numbers on receivables, same as before.',
    route: 'customers',
  },
  {
    id: 'switch', task: 'Bring data over from the old system',
    terms: ['import', 'convert', 'conversion', 'switch', 'migrate', 'migration', 'export', 'upload', 'files'],
    oldWay: 'A conversion team took weeks, and you found out at month end whether it was right.',
    newWay: 'Switch Center. Drop in the files as they come out of the old system. Clutch checks that everything ties out before you go live, and you can roll back until live work starts.',
    route: 'switch',
  },
];

export const SHORTCUTS: [string, string][] = [
  ['Ctrl+K or /', 'Command bar: screens, old terms, account numbers'],
  ['G then J', 'Journal entry'],
  ['G then E', 'Entries'],
  ['G then L', 'GL inquiry'],
  ['G then S', 'Schedules'],
  ['G then T', 'Trial balance'],
  ['G then F', 'Financial statement'],
  ['G then C', 'Chart of accounts'],
  ['G then M', 'Month end'],
  ['G then H', 'Home'],
  ['Enter', 'Journal entry: next field'],
  ['=', 'Journal entry: fill the amount that balances the entry'],
  ['Ctrl+Enter', 'Journal entry: post'],
  ['Esc', 'Close the command bar or a dialog'],
];
