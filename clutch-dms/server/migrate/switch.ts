/**
 * The switch: bring legacy files in, prove they tie out, then go live in one transaction.
 * Raw files are kept so every check can be re-run against exactly what was imported.
 */
import { all, audit, one, run, tx, type DB } from '../db.ts';
import { formatCents, parseDate } from '../../shared/money.ts';
import { parseText, ParseError, type Table } from './parse.ts';
import { autoMap, detectDataset, profileFor, PROFILES, type Dataset, type Mapping } from './profiles.ts';
import {
  ACCOUNT_TYPES, normalize, guessTypeFromNumber,
  type AccountType, type CoaRec, type CustomerRec, type GlRec, type Issue, type SchedRec, type TbRec, type VendorRec,
} from './normalize.ts';
import { AppError, accountByNumber, createAccount, ensureJournal, postEntry, setPeriod, type Account } from '../ledger/ledger.ts';
import { trialBalance } from '../ledger/reports.ts';

export const UNRECONCILED = 'UNRECONCILED';
export const OPENING = 'OPENING';

export interface SwitchRow { id: number; store_id: number; source_system: string; cutover_date: string; status: 'draft' | 'live'; created_at: string; went_live_at: string | null; went_live_by: string | null; conversion_entry_id: number | null }
interface FileRow { id: number; switch_id: number; dataset: Dataset; filename: string; raw_text: string; mapping: string; uploaded_at: string }

export function getSwitch(db: DB, storeId: number, id: number): SwitchRow {
  const s = one<SwitchRow>(db, 'SELECT * FROM switches WHERE id = ? AND store_id = ?', id, storeId);
  if (!s) throw new AppError('Switch not found.', 404);
  return s;
}

export function listSwitches(db: DB, storeId: number): SwitchRow[] {
  return all(db, 'SELECT * FROM switches WHERE store_id = ? ORDER BY id DESC', storeId);
}

export function createSwitch(db: DB, storeId: number, cutoverDate: string, sourceSystem: string, actor: string): SwitchRow {
  const d = parseDate(cutoverDate);
  if (!d) throw new AppError('Pick the cutover date: the date of the trial balance you are bringing over.');
  if (one(db, "SELECT 1 FROM switches WHERE store_id = ? AND status = 'live'", storeId)) throw new AppError('This store has already gone live. Roll that switch back first to start a new one.');
  const r = run(db, 'INSERT INTO switches (store_id, source_system, cutover_date) VALUES (?, ?, ?)', storeId, sourceSystem || 'CDK', d);
  audit(db, storeId, actor, 'switch.create', { cutoverDate: d, sourceSystem });
  return getSwitch(db, storeId, Number(r.lastInsertRowid));
}

export function updateSwitch(db: DB, storeId: number, id: number, patch: { cutoverDate?: string; sourceSystem?: string }): SwitchRow {
  const s = getSwitch(db, storeId, id);
  if (s.status === 'live') throw new AppError('This switch is live. Roll it back to change it.');
  const d = patch.cutoverDate ? parseDate(patch.cutoverDate) : s.cutover_date;
  if (!d) throw new AppError('Enter the cutover date as YYYY-MM-DD.');
  run(db, 'UPDATE switches SET cutover_date = ?, source_system = ? WHERE id = ?', d, patch.sourceSystem ?? s.source_system, id);
  return getSwitch(db, storeId, id);
}

// ---------- files ----------

function tableOf(f: FileRow): Table { return parseText(f.raw_text); }

export function fileSummary(f: FileRow, opts: { preview?: number } = {}) {
  const profile = profileFor(f.dataset);
  const mapping = JSON.parse(f.mapping) as Mapping;
  try {
    const table = tableOf(f);
    const norm = normalize(f.dataset, table, mapping);
    return {
      id: f.id, filename: f.filename, dataset: f.dataset, datasetName: profile.name, format: table.format,
      headers: table.headers, mapping, fields: profile.fields.map(({ key, label, required, kind }) => ({ key, label, required: !!required, kind })),
      amountMode: profile.amountMode ?? null,
      rows: table.rows.length, skipped: table.skipped, records: norm.records.length,
      preview: table.rows.slice(0, opts.preview ?? 0), previewLines: table.lines.slice(0, opts.preview ?? 0),
      errors: norm.issues.filter((i) => i.level === 'error').length,
      warnings: norm.issues.filter((i) => i.level === 'warning').length,
      issues: norm.issues.slice(0, 200), parseError: null as string | null, uploaded_at: f.uploaded_at,
    };
  } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    return {
      id: f.id, filename: f.filename, dataset: f.dataset, datasetName: profile.name, format: null, headers: [], mapping,
      fields: profile.fields.map(({ key, label, required, kind }) => ({ key, label, required: !!required, kind })), amountMode: profile.amountMode ?? null,
      rows: 0, skipped: 0, records: 0, preview: [], previewLines: [], errors: 1, warnings: 0,
      issues: [{ level: 'error', message: e.message } as Issue], parseError: e.message, uploaded_at: f.uploaded_at,
    };
  }
}

function getFile(db: DB, switchId: number, fileId: number): FileRow {
  const f = one<FileRow>(db, 'SELECT * FROM switch_files WHERE id = ? AND switch_id = ?', fileId, switchId);
  if (!f) throw new AppError('File not found.', 404);
  return f;
}

function assertDraft(s: SwitchRow) {
  if (s.status === 'live') throw new AppError('This switch is live. Roll it back to change its files.');
}

export function addFile(db: DB, storeId: number, switchId: number, filename: string, text: string, dataset?: Dataset) {
  const s = getSwitch(db, storeId, switchId);
  assertDraft(s);
  if (!text?.trim()) throw new AppError(`${filename} is empty.`);
  let table: Table;
  try { table = parseText(text); } catch (e) {
    if (e instanceof ParseError) throw new AppError(`${filename}: ${e.message}`);
    throw e;
  }
  const same = one<{ filename: string }>(db, 'SELECT filename FROM switch_files WHERE switch_id = ? AND raw_text = ?', switchId, text);
  if (same) throw new AppError(`${filename} is the same file as ${same.filename}, which is already here. It was not added again.`, 409);
  const detected = detectDataset(table.headers, filename);
  const ds = dataset && PROFILES.some((p) => p.dataset === dataset) ? dataset : detected.dataset;
  const mapping = autoMap(ds, table.headers);
  const r = run(db, 'INSERT INTO switch_files (switch_id, dataset, filename, raw_text, mapping) VALUES (?, ?, ?, ?, ?)', switchId, ds, filename, text, JSON.stringify(mapping));
  return { ...fileSummary(getFile(db, switchId, Number(r.lastInsertRowid)), { preview: 12 }), confidence: detected.confidence };
}

export function getFileView(db: DB, storeId: number, switchId: number, fileId: number) {
  getSwitch(db, storeId, switchId);
  return fileSummary(getFile(db, switchId, fileId), { preview: 15 });
}

export function updateFile(db: DB, storeId: number, switchId: number, fileId: number, patch: { dataset?: Dataset; mapping?: Mapping }) {
  assertDraft(getSwitch(db, storeId, switchId));
  const f = getFile(db, switchId, fileId);
  let dataset = f.dataset;
  let mapping = JSON.parse(f.mapping) as Mapping;
  if (patch.dataset && patch.dataset !== f.dataset) {
    profileFor(patch.dataset);
    dataset = patch.dataset;
    mapping = autoMap(dataset, tableOf(f).headers);
  }
  if (patch.mapping) {
    const keys = new Set(profileFor(dataset).fields.map((x) => x.key));
    mapping = Object.fromEntries([...keys].map((k) => [k, patch.mapping![k] == null ? null : Number(patch.mapping![k])]));
  }
  run(db, 'UPDATE switch_files SET dataset = ?, mapping = ? WHERE id = ?', dataset, JSON.stringify(mapping), fileId);
  return fileSummary(getFile(db, switchId, fileId), { preview: 15 });
}

export function deleteFile(db: DB, storeId: number, switchId: number, fileId: number) {
  assertDraft(getSwitch(db, storeId, switchId));
  getFile(db, switchId, fileId);
  run(db, 'DELETE FROM switch_files WHERE id = ?', fileId);
}

// ---------- loading everything ----------

export interface Loaded {
  coa: CoaRec[]; tb: TbRec[]; schedule: SchedRec[]; gl: GlRec[]; vendors: VendorRec[]; customers: CustomerRec[];
  /** Accounts written without their leading zeros in one file ("31") and matched to the full number in another ("031"). */
  rezeroed: { from: string; to: string }[];
  /** Rows that repeat across files of the same kind, which would double balances or history. */
  overlaps: { dataset: 'tb' | 'schedule' | 'gl'; filename: string; earlier: string; repeated: number; records: number }[];
  files: Record<Dataset, { id: number; filename: string; errors: number; warnings: number; records: number; issues: Issue[] }[]>;
}

interface LoadedFile { dataset: Dataset; filename: string; records: unknown[] }
const unpad = (n: string) => n.replace(/^0+(?=\d)/, '');

/**
 * Excel drops leading zeros when it opens a CSV, so "031" in the chart comes back as "31" in the trial balance.
 * Uses the longest spelling, unless one file holds both spellings, which means they are different accounts.
 */
function restoreLeadingZeros(files: LoadedFile[]): { from: string; to: string }[] {
  const spellings = new Map<string, Set<string>>();
  const distinct = new Set<string>();
  const withAccounts = files.filter((f) => f.dataset !== 'vendors' && f.dataset !== 'customers');
  for (const f of withAccounts) {
    const here = new Map<string, string>();
    for (const { account } of f.records as { account: string }[]) {
      const k = unpad(account);
      if (here.has(k) && here.get(k) !== account) distinct.add(k);
      here.set(k, account);
      const s = spellings.get(k);
      if (s) s.add(account); else spellings.set(k, new Set([account]));
    }
  }
  const fix = new Map<string, string>();
  for (const [k, s] of spellings) {
    if (s.size < 2 || distinct.has(k)) continue;
    const to = [...s].reduce((a, b) => (b.length > a.length ? b : a));
    for (const from of s) if (from !== to) fix.set(from, to);
  }
  if (fix.size) for (const f of withAccounts) for (const r of f.records as { account: string }[]) r.account = fix.get(r.account) ?? r.account;
  return [...fix].map(([from, to]) => ({ from, to }));
}

function findOverlaps(files: LoadedFile[]): Loaded['overlaps'] {
  const out: Loaded['overlaps'] = [];
  const keys = {
    tb: (r: unknown) => (r as TbRec).account,
    schedule: (r: unknown) => { const s = r as SchedRec; return [s.account, s.control, s.date, s.reference, s.amount].join('|'); },
    gl: (r: unknown) => { const g = r as GlRec; return [g.date, g.account, g.journal, g.reference, g.control, g.description, g.amount].join('|'); },
  };
  for (const dataset of ['tb', 'schedule', 'gl'] as const) {
    const mine = files.filter((f) => f.dataset === dataset);
    if (mine.length < 2) continue;
    const seenIn = new Map<string, string>();
    for (const f of mine) {
      const ks = f.records.map(keys[dataset]);
      const hits = ks.filter((k) => seenIn.has(k));
      if (hits.length) out.push({ dataset, filename: f.filename, earlier: seenIn.get(hits[0])!, repeated: hits.length, records: ks.length });
      for (const k of ks) if (!seenIn.has(k)) seenIn.set(k, f.filename);
    }
  }
  return out;
}

export function loadSwitch(db: DB, switchId: number): Loaded {
  const out: Loaded = { coa: [], tb: [], schedule: [], gl: [], vendors: [], customers: [], rezeroed: [], overlaps: [], files: { coa: [], tb: [], schedule: [], gl: [], vendors: [], customers: [] } };
  const loadedFiles: LoadedFile[] = [];
  for (const f of all<FileRow>(db, 'SELECT * FROM switch_files WHERE switch_id = ? ORDER BY id', switchId)) {
    let issues: Issue[] = [];
    let records: unknown[] = [];
    try {
      const n = normalize(f.dataset, tableOf(f), JSON.parse(f.mapping));
      issues = n.issues; records = n.records;
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      issues = [{ level: 'error', message: e.message }];
    }
    const into = out[f.dataset] as unknown[];
    for (const r of records) into.push(r);
    loadedFiles.push({ dataset: f.dataset, filename: f.filename, records });
    out.files[f.dataset].push({ id: f.id, filename: f.filename, errors: issues.filter((i) => i.level === 'error').length, warnings: issues.filter((i) => i.level === 'warning').length, records: records.length, issues });
  }
  out.rezeroed = restoreLeadingZeros(loadedFiles);
  out.overlaps = findOverlaps(loadedFiles);
  return out;
}

// ---------- account map ----------

export interface MapRow {
  legacy: string; legacyName: string; action: 'keep' | 'map' | 'ignore'; target: string; name: string;
  type: AccountType | null; typeGuessed: boolean; department: string; scheduled: boolean;
  inChart: boolean; tbBalance: number; existing: boolean; existingName?: string; customized: boolean;
}

interface StoredMap { legacy_number: string; action: 'keep' | 'map' | 'ignore'; target_number: string; name: string; type: AccountType | null; department: string; scheduled: number }

export function accountMap(db: DB, storeId: number, sw: SwitchRow, loaded = loadSwitch(db, sw.id)): MapRow[] {
  const stored = new Map(all<StoredMap>(db, 'SELECT * FROM account_map WHERE switch_id = ?', sw.id).map((r) => [r.legacy_number, r]));
  const tbBal = new Map<string, number>();
  for (const r of loaded.tb) tbBal.set(r.account, (tbBal.get(r.account) ?? 0) + r.amount);
  const schedAccts = new Set(loaded.schedule.map((r) => r.account));
  const names = new Map<string, string>();
  for (const r of loaded.tb) if (r.description) names.set(r.account, r.description);
  const coa = new Map(loaded.coa.map((r) => [r.account, r]));
  const legacy = new Set<string>([...coa.keys(), ...tbBal.keys(), ...schedAccts, ...loaded.gl.map((r) => r.account)]);

  return [...legacy].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((num) => {
    const c = coa.get(num);
    const legacyName = c?.description || names.get(num) || '';
    const defType = c?.type ?? guessTypeFromNumber(num);
    const s = stored.get(num);
    const target = s?.target_number ?? num;
    const existing = sw.status === 'live' ? undefined : accountByNumber(db, storeId, target);
    const row: MapRow = {
      legacy: num, legacyName,
      action: s?.action ?? (existing ? 'map' : 'keep'),
      target,
      name: s?.name || legacyName || `Account ${num}`,
      type: (s?.type as AccountType) ?? defType ?? null,
      typeGuessed: !s?.type && (!c || c.typeGuessed),
      department: s?.department ?? c?.department ?? '',
      scheduled: s ? !!s.scheduled : !!c?.scheduled || schedAccts.has(num),
      inChart: !!c, tbBalance: tbBal.get(num) ?? 0,
      existing: !!existing, existingName: existing?.name, customized: !!s,
    };
    if (existing) { row.type = existing.type; row.typeGuessed = false; row.name = existing.name; row.scheduled = !!existing.scheduled; }
    return row;
  });
}

export function saveAccountMap(db: DB, storeId: number, switchId: number, rows: Partial<MapRow & { legacy: string }>[]) {
  const sw = getSwitch(db, storeId, switchId);
  assertDraft(sw);
  tx(db, () => {
    for (const r of rows) {
      if (!r || typeof r.legacy !== 'string' || !r.legacy) continue;
      if ([r.target, r.name, r.department].some((v) => v != null && typeof v !== 'string')) throw new AppError('Account, name and department must be text.');
      const action = r.action ?? 'keep';
      if (!['keep', 'map', 'ignore'].includes(action)) throw new AppError('Unknown action.');
      const target = (action === 'keep' ? r.legacy : r.target ?? r.legacy).trim();
      if (!/^[A-Za-z0-9.\-]{1,20}$/.test(target)) throw new AppError(`"${target}" is not a valid account number.`);
      if (r.type && !ACCOUNT_TYPES.includes(r.type)) throw new AppError(`Unknown type ${r.type}.`);
      run(db, `INSERT INTO account_map (switch_id, legacy_number, action, target_number, name, type, department, scheduled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (switch_id, legacy_number) DO UPDATE SET action = excluded.action, target_number = excluded.target_number, name = excluded.name,
        type = excluded.type, department = excluded.department, scheduled = excluded.scheduled`,
        switchId, r.legacy, action, target, r.name ?? '', r.type ?? null, r.department ?? '', r.scheduled ? 1 : 0);
    }
  });
}

export function resetAccountMap(db: DB, storeId: number, switchId: number) {
  assertDraft(getSwitch(db, storeId, switchId));
  run(db, 'DELETE FROM account_map WHERE switch_id = ?', switchId);
}

// ---------- tie-out ----------

export type Status = 'pass' | 'warn' | 'fail' | 'skip';

export interface ConversionLine { account: string; control: string; memo: string; amount: number; itemDate?: string | null }

interface Target { number: string; name: string; type: AccountType | null; department: string; scheduled: boolean; create: boolean; legacy: string[] }

function targets(map: MapRow[]): Map<string, Target> {
  const t = new Map<string, Target>();
  for (const r of map) {
    if (r.action === 'ignore') continue;
    const cur = t.get(r.target);
    if (cur) { cur.legacy.push(r.legacy); cur.scheduled ||= r.scheduled; continue; }
    t.set(r.target, { number: r.target, name: r.name, type: r.type, department: r.department, scheduled: r.scheduled, create: !r.existing, legacy: [r.legacy] });
  }
  return t;
}

/** The opening entry: one line per account, broken out by control number for scheduled accounts. */
export function conversionLines(map: MapRow[], loaded: Loaded) {
  const byLegacy = new Map(map.map((r) => [r.legacy, r]));
  const tgt = targets(map);
  const tbByTarget = new Map<string, number>();
  for (const r of loaded.tb) {
    const m = byLegacy.get(r.account);
    if (!m || m.action === 'ignore') continue;
    tbByTarget.set(m.target, (tbByTarget.get(m.target) ?? 0) + r.amount);
  }
  const itemsByTarget = new Map<string, Map<string, { amount: number; memo: string; date: string | null }>>();
  for (const r of loaded.schedule) {
    const m = byLegacy.get(r.account);
    if (!m || m.action === 'ignore') continue;
    const ctl = (r.control || '').toUpperCase() || UNRECONCILED;
    const mm = itemsByTarget.get(m.target) ?? new Map();
    const cur = mm.get(ctl) ?? { amount: 0, memo: r.description || r.reference || '', date: null };
    cur.amount += r.amount;
    if (r.date && (!cur.date || r.date < cur.date)) cur.date = r.date;
    mm.set(ctl, cur);
    itemsByTarget.set(m.target, mm);
  }
  const lines: ConversionLine[] = [];
  const ties: { account: string; name: string; gl: number; scheduled: number; variance: number; items: number; hasItems: boolean }[] = [];
  for (const [num, t] of [...tgt.entries()].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))) {
    const bal = tbByTarget.get(num) ?? 0;
    if (!t.scheduled) {
      if (bal !== 0) lines.push({ account: num, control: '', memo: 'Opening balance', amount: bal });
      continue;
    }
    const items = itemsByTarget.get(num);
    if (!items || items.size === 0) {
      if (bal !== 0) lines.push({ account: num, control: OPENING, memo: 'Opening balance (no open items supplied)', amount: bal });
      ties.push({ account: num, name: t.name, gl: bal, scheduled: 0, variance: bal, items: 0, hasItems: false });
      continue;
    }
    let sum = 0;
    let count = 0;
    for (const [ctl, it] of [...items.entries()].sort()) {
      if (it.amount === 0) continue;
      lines.push({ account: num, control: ctl, memo: it.memo || 'Opening item', amount: it.amount, itemDate: it.date });
      sum += it.amount; count++;
    }
    const variance = bal - sum;
    if (variance !== 0) lines.push({ account: num, control: UNRECONCILED, memo: 'Schedule did not tie to GL at cutover', amount: variance });
    ties.push({ account: num, name: t.name, gl: bal, scheduled: sum, variance, items: count, hasItems: true });
  }
  return { lines, ties, targets: tgt };
}

export interface CheckSection { key: string; title: string; status: Status; summary: string; details?: string[] }

export function check(db: DB, storeId: number, switchId: number) {
  const sw = getSwitch(db, storeId, switchId);
  const loaded = loadSwitch(db, switchId);
  const map = accountMap(db, storeId, sw, loaded);
  const sections: CheckSection[] = [];
  const counts = Object.fromEntries(PROFILES.map((p) => [p.dataset, loaded.files[p.dataset].reduce((s, f) => s + f.records, 0)])) as Record<Dataset, number>;

  // 1. Files
  const fileProblems: string[] = [];
  let fileStatus: Status = 'pass';
  for (const p of PROFILES) {
    const fs = loaded.files[p.dataset];
    if (!fs.length && p.requiredForGoLive) { fileStatus = 'fail'; fileProblems.push(`Missing: ${p.name}.`); }
    for (const f of fs) {
      if (f.errors) {
        const blocking = p.dataset === 'coa' || p.dataset === 'tb';
        if (blocking) fileStatus = 'fail'; else if (fileStatus === 'pass') fileStatus = 'warn';
        fileProblems.push(`${f.filename}: ${f.errors} row${f.errors === 1 ? '' : 's'} could not be read${blocking ? '' : ' and will be skipped'}. ${f.issues.find((i) => i.level === 'error')?.message ?? ''}`);
      }
    }
  }
  for (const o of loaded.overlaps) {
    // One trial balance per account; schedules and history may share a few look-alike rows, but not most of a file.
    const blocking = o.dataset === 'tb' || o.repeated * 2 >= o.records;
    if (blocking) fileStatus = 'fail'; else if (fileStatus === 'pass') fileStatus = 'warn';
    const what = o.dataset === 'tb' ? 'accounts' : 'rows';
    fileProblems.push(`${o.filename} repeats ${o.repeated.toLocaleString()} of its ${o.records.toLocaleString()} ${what} from ${o.earlier}, so they would count twice.${blocking ? ' Remove the older file.' : ''}`);
  }
  if (!loaded.files.schedule.length && fileStatus === 'pass') { fileStatus = 'warn'; fileProblems.push('No schedule file. Scheduled accounts will open with one OPENING control each instead of their open items.'); }
  sections.push({ key: 'files', title: 'Files', status: fileStatus, summary: fileStatus === 'pass' ? 'All files read cleanly.' : fileStatus === 'warn' ? 'Files read, with notes.' : 'Some files are missing, unreadable or uploaded twice.', details: fileProblems });

  // 2. Trial balance balances
  let debits = 0, credits = 0;
  for (const r of loaded.tb) { if (r.amount > 0) debits += r.amount; else credits -= r.amount; }
  const diff = debits - credits;
  sections.push({
    key: 'tb', title: 'Trial balance balances', status: !loaded.tb.length ? 'fail' : diff === 0 ? 'pass' : 'fail',
    summary: !loaded.tb.length ? 'No trial balance yet.' : diff === 0
      ? `Debits and credits both total ${formatCents(debits)} across ${loaded.tb.length} accounts.`
      : `Debits ${formatCents(debits)} and credits ${formatCents(credits)} are off by ${formatCents(Math.abs(diff))}. Check the export covers every account, including retained earnings / current year income.`,
  });

  // 3. Accounts
  const acctProblems: string[] = [];
  let acctStatus: Status = map.length ? 'pass' : 'skip';
  const untyped = map.filter((r) => r.action !== 'ignore' && !r.type);
  if (untyped.length) { acctStatus = 'fail'; acctProblems.push(`${untyped.length} account${untyped.length === 1 ? ' needs' : 's need'} a type: ${untyped.slice(0, 8).map((r) => r.legacy).join(', ')}${untyped.length > 8 ? '…' : ''}.`); }
  const ignoredWithBal = map.filter((r) => r.action === 'ignore' && r.tbBalance !== 0);
  if (ignoredWithBal.length) { acctStatus = 'fail'; acctProblems.push(`Accounts set to "don't bring over" still have a balance: ${ignoredWithBal.map((r) => `${r.legacy} (${formatCents(r.tbBalance)})`).join(', ')}. Map them to another account instead.`); }
  if (loaded.rezeroed.length) { if (acctStatus === 'pass') acctStatus = 'warn'; acctProblems.push(`${loaded.rezeroed.length} account number${loaded.rezeroed.length === 1 ? '' : 's'} lost leading zeros (Excel does this) and ${loaded.rezeroed.length === 1 ? 'was' : 'were'} matched back: ${loaded.rezeroed.slice(0, 8).map((r) => `${r.from} → ${r.to}`).join(', ')}${loaded.rezeroed.length > 8 ? '…' : ''}.`); }
  const notInChart = map.filter((r) => !r.inChart && r.action !== 'ignore');
  if (notInChart.length && loaded.coa.length) { if (acctStatus === 'pass') acctStatus = 'warn'; acctProblems.push(`${notInChart.length} account${notInChart.length === 1 ? ' is' : 's are'} used in your files but missing from the chart: ${notInChart.slice(0, 8).map((r) => r.legacy).join(', ')}${notInChart.length > 8 ? '…' : ''}. They will be created.`); }
  const guessed = map.filter((r) => r.action !== 'ignore' && r.typeGuessed && r.type);
  if (guessed.length) { if (acctStatus === 'pass') acctStatus = 'warn'; acctProblems.push(`${guessed.length} account type${guessed.length === 1 ? ' was' : 's were'} guessed from the account number. Review them on Match accounts.`); }
  const conflictTypes: string[] = [];
  const byTarget = new Map<string, MapRow[]>();
  for (const r of map) if (r.action !== 'ignore') byTarget.set(r.target, [...(byTarget.get(r.target) ?? []), r]);
  for (const [t, rs] of byTarget) if (new Set(rs.map((r) => r.type)).size > 1) conflictTypes.push(t);
  if (conflictTypes.length) { acctStatus = 'fail'; acctProblems.push(`Accounts of different types are combined into ${conflictTypes.join(', ')}.`); }
  const consolidated = [...byTarget.values()].filter((rs) => rs.length > 1).length;
  const creating = new Set(map.filter((r) => r.action !== 'ignore' && !r.existing).map((r) => r.target)).size;
  sections.push({
    key: 'accounts', title: 'Accounts', status: acctStatus,
    summary: `${map.length} legacy accounts → ${byTarget.size} Clutch accounts (${creating} new${consolidated ? `, ${consolidated} combined` : ''}). ${map.filter((r) => r.action === 'keep').length} keep their number.`,
    details: acctProblems,
  });

  // 4. Schedules tie to GL
  const conv = conversionLines(map, loaded);
  const ties = conv.ties;
  const off = ties.filter((t) => t.hasItems && t.variance !== 0);
  const noItems = ties.filter((t) => !t.hasItems && t.gl !== 0);
  sections.push({
    key: 'schedules', title: 'Schedules tie to the GL', status: !ties.length ? 'skip' : off.length || noItems.length ? 'warn' : 'pass',
    summary: !ties.length ? 'No scheduled accounts.' : off.length
      ? `${ties.length - off.length - noItems.length} of ${ties.length} scheduled accounts tie to the penny. ${off.length} ${off.length === 1 ? 'does' : 'do'} not; the difference posts under control ${UNRECONCILED} so it shows on the schedule for cleanup.`
      : noItems.length ? `${noItems.length} scheduled account${noItems.length === 1 ? ' has' : 's have'} a balance but no open items; ${noItems.length === 1 ? 'it opens' : 'they open'} under control ${OPENING}.`
      : `All ${ties.length} scheduled accounts tie to the penny.`,
    details: [
      ...off.map((t) => `${t.account} ${t.name}: GL ${formatCents(t.gl)}, schedule ${formatCents(t.scheduled)}, difference ${formatCents(t.variance)}.`),
      ...noItems.map((t) => `${t.account} ${t.name}: ${formatCents(t.gl)} with no open items.`),
    ],
  });

  // 5. GL history
  if (loaded.gl.length) {
    const groups = new Map<string, number>();
    for (const r of loaded.gl) {
      const k = `${r.date}|${r.journal}|${r.reference}`;
      groups.set(k, (groups.get(k) ?? 0) + r.amount);
    }
    const unbalanced = [...groups.entries()].filter(([, v]) => v !== 0);
    const after = loaded.gl.filter((r) => r.date > sw.cutover_date).length;
    const dates = loaded.gl.map((r) => r.date).sort();
    const det: string[] = [];
    if (unbalanced.length) det.push(`${unbalanced.length} of ${groups.size} entries (date + journal + reference) do not net to zero, for example ${unbalanced.slice(0, 3).map(([k, v]) => `${k.split('|').filter(Boolean).join(' ')} (${formatCents(v)})`).join('; ')}. This is normal if the export was filtered to some accounts.`);
    if (after) det.push(`${after} rows are dated after the cutover date. They are kept as history only.`);
    sections.push({ key: 'history', title: 'GL history', status: det.length ? 'warn' : 'pass', summary: `${loaded.gl.length.toLocaleString()} history lines from ${dates[0]} to ${dates[dates.length - 1]} will be searchable in GL inquiry.`, details: det });
  } else {
    sections.push({ key: 'history', title: 'GL history', status: 'skip', summary: 'No GL detail. Add it to keep past entries searchable after the switch (optional).' });
  }

  // 6. Opening entry
  const total = conv.lines.reduce((s, l) => s + l.amount, 0);
  const debitTotal = conv.lines.reduce((s, l) => s + (l.amount > 0 ? l.amount : 0), 0);
  sections.push({
    key: 'opening', title: 'Opening entry', status: !conv.lines.length ? 'fail' : total === 0 ? 'pass' : 'fail',
    summary: !conv.lines.length ? 'Nothing to post yet.' : total === 0
      ? `One balanced entry dated ${sw.cutover_date} with ${conv.lines.length.toLocaleString()} lines. Every account opens at its trial balance amount; schedule items keep their original dates so aging carries over.`
      : `The opening entry would be off by ${formatCents(total)}.`,
  });

  const ready = sw.status === 'draft' && sections.every((s) => s.status !== 'fail');
  return {
    switch: sw, ready, sections, counts,
    ties, conversion: { lines: conv.lines.length, debits: debitTotal },
    files: Object.fromEntries(Object.entries(loaded.files).map(([k, v]) => [k, v.map(({ issues: _i, ...rest }) => rest)])),
  };
}

// ---------- go live ----------

const monthEnd = (d: string) => {
  const [y, m] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

function prevPeriods(cutover: string, closeCutoverMonth: boolean, earliest: string): string[] {
  const out: string[] = [];
  const [cy, cm] = cutover.split('-').map(Number);
  let [y, m] = earliest.split('-').map(Number);
  while (y < cy || (y === cy && m < cm) || (closeCutoverMonth && y === cy && m === cm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

export function goLive(db: DB, storeId: number, switchId: number, actor: string) {
  const c = check(db, storeId, switchId);
  if (c.switch.status === 'live') throw new AppError('This switch is already live.');
  if (!c.ready) throw new AppError('The tie-out has items that must be fixed first.', 422, c.sections.filter((s) => s.status === 'fail'));
  const sw = c.switch;
  const loaded = loadSwitch(db, switchId);
  const map = accountMap(db, storeId, sw, loaded);
  const conv = conversionLines(map, loaded);

  return tx(db, () => {
    for (const t of conv.targets.values()) {
      if (!t.create) continue;
      if (accountByNumber(db, storeId, t.number)) continue;
      createAccount(db, storeId, { number: t.number, name: t.name, type: t.type!, department: t.department, scheduled: t.scheduled }, actor, switchId);
    }
    // Existing scheduled accounts may receive lines without a control; give those the OPENING control.
    const lines = conv.lines.map((l) => {
      const a = accountByNumber(db, storeId, l.account) as Account;
      return a.scheduled && !l.control ? { ...l, control: OPENING } : l;
    });
    ensureJournal(db, storeId, 'CNV', 'Conversion (opening balances)');
    const entryId = postEntry(db, storeId, {
      journal: 'CNV', date: sw.cutover_date, reference: `SWITCH-${switchId}`,
      description: `Opening balances from ${sw.source_system} as of ${sw.cutover_date}`, lines,
    }, actor, { source: 'conversion', switchId, allowClosed: true });

    const byLegacy = new Map(map.map((r) => [r.legacy, r]));
    const insH = db.prepare('INSERT INTO legacy_history (store_id, switch_id, date, legacy_account, account_number, journal, reference, control, description, amount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const r of loaded.gl) {
      const m = byLegacy.get(r.account);
      insH.run(storeId, switchId, r.date, r.account, m && m.action !== 'ignore' ? m.target : r.account, r.journal, r.reference, r.control.toUpperCase(), r.description, r.amount);
    }
    const insV = db.prepare(`INSERT INTO vendors (store_id, number, name, address, city, state, zip, phone, terms, tax_id, is_1099, switch_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (store_id, number) DO NOTHING`);
    for (const v of loaded.vendors) insV.run(storeId, v.number, v.name || v.number, v.address, v.city, v.state, v.zip, v.phone, v.terms, v.taxId, v.is1099 ? 1 : 0, switchId);
    const insC = db.prepare(`INSERT INTO customers (store_id, number, name, address, city, state, zip, phone, email, switch_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (store_id, number) DO NOTHING`);
    for (const cu of loaded.customers) insC.run(storeId, cu.number, cu.name || cu.number, cu.address, cu.city, cu.state, cu.zip, cu.phone, cu.email, switchId);

    // Lock the months the old system owns.
    const isMonthEnd = monthEnd(sw.cutover_date) === sw.cutover_date;
    const earliest = [sw.cutover_date, ...loaded.gl.map((r) => r.date)].sort()[0];
    for (const p of prevPeriods(sw.cutover_date, isMonthEnd, earliest)) {
      const existing = one<{ status: string }>(db, 'SELECT status FROM periods WHERE store_id = ? AND period = ?', storeId, p);
      if (existing?.status === 'closed') continue;
      setPeriod(db, storeId, p, 'closed', actor, switchId);
    }
    run(db, "UPDATE switches SET status = 'live', went_live_at = datetime('now'), went_live_by = ?, conversion_entry_id = ? WHERE id = ?", actor, entryId, switchId);
    audit(db, storeId, actor, 'switch.live', { switchId, entryId, lines: lines.length });
    return { entryId, lines: lines.length, accountsCreated: [...conv.targets.values()].filter((t) => t.create).length, history: loaded.gl.length, vendors: loaded.vendors.length, customers: loaded.customers.length };
  });
}

export function rollbackBlockers(db: DB, storeId: number, sw: SwitchRow): number {
  return one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM entries WHERE store_id = ? AND (switch_id IS NULL OR switch_id != ?) AND (date >= ? OR posted_at >= ?)`,
    storeId, sw.id, sw.cutover_date, (sw.went_live_at ?? '').replace('T', ' '))!.n;
}

export function rollback(db: DB, storeId: number, switchId: number, actor: string) {
  const sw = getSwitch(db, storeId, switchId);
  if (sw.status !== 'live') throw new AppError('This switch is not live.');
  const blockers = rollbackBlockers(db, storeId, sw);
  if (blockers) throw new AppError(`${blockers} entr${blockers === 1 ? 'y has' : 'ies have'} been posted since going live, so the switch can no longer be rolled back. Correct balances with a journal entry instead.`, 409);
  tx(db, () => {
    run(db, 'DELETE FROM entries WHERE store_id = ? AND switch_id = ?', storeId, switchId);
    run(db, 'DELETE FROM legacy_history WHERE store_id = ? AND switch_id = ?', storeId, switchId);
    run(db, 'DELETE FROM vendors WHERE store_id = ? AND switch_id = ?', storeId, switchId);
    run(db, 'DELETE FROM customers WHERE store_id = ? AND switch_id = ?', storeId, switchId);
    run(db, 'DELETE FROM accounts WHERE store_id = ? AND created_by_switch = ? AND NOT EXISTS (SELECT 1 FROM entry_lines l WHERE l.account_id = accounts.id)', storeId, switchId);
    run(db, 'DELETE FROM periods WHERE store_id = ? AND closed_by_switch = ?', storeId, switchId);
    run(db, "UPDATE switches SET status = 'draft', went_live_at = NULL, went_live_by = NULL, conversion_entry_id = NULL WHERE id = ?", switchId);
    audit(db, storeId, actor, 'switch.rollback', { switchId });
  });
}

// ---------- parallel month ----------

/** Compares the old system's trial balance with Clutch's for the same date, through the account map. */
export function parallelCompare(db: DB, storeId: number, switchId: number, text: string, asOf: string) {
  const sw = getSwitch(db, storeId, switchId);
  const date = parseDate(asOf);
  if (!date) throw new AppError('Pick the date of the legacy trial balance.');
  let table: Table;
  try { table = parseText(text); } catch (e) { if (e instanceof ParseError) throw new AppError(e.message); throw e; }
  const mapping = autoMap('tb', table.headers);
  const n = normalize('tb', table, mapping);
  if (n.issues.some((i) => i.level === 'error' && !i.line)) throw new AppError(n.issues[0].message);
  const legacyMap = new Map(all<StoredMap>(db, 'SELECT * FROM account_map WHERE switch_id = ?', sw.id).map((r) => [r.legacy_number, r]));
  const legacy = new Map<string, { amount: number; from: string[] }>();
  // The parallel trial balance may also have been through Excel; match numbers that lost leading zeros.
  const known = new Set([...legacyMap.keys(), ...trialBalance(db, storeId, date, { includeZero: true }).rows.map((r) => r.number)]);
  const byUnpadded = new Map<string, string | null>();
  for (const k of known) byUnpadded.set(unpad(k), byUnpadded.has(unpad(k)) ? null : k);
  for (const r of n.records as TbRec[]) if (!known.has(r.account)) r.account = byUnpadded.get(unpad(r.account)) ?? r.account;
  for (const r of n.records as TbRec[]) {
    const m = legacyMap.get(r.account);
    if (m?.action === 'ignore') continue;
    const t = m?.target_number ?? r.account;
    const cur = legacy.get(t) ?? { amount: 0, from: [] };
    cur.amount += r.amount; cur.from.push(r.account);
    legacy.set(t, cur);
  }
  const ours = trialBalance(db, storeId, date, { includeZero: true });
  const oursBy = new Map(ours.rows.map((r) => [r.number, r]));
  const numbers = new Set([...legacy.keys(), ...ours.rows.filter((r) => r.balance !== 0).map((r) => r.number)]);
  const rows = [...numbers].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((num) => {
    const l = legacy.get(num);
    const o = oursBy.get(num);
    return { account: num, name: o?.name ?? '', legacyAccounts: l?.from ?? [], legacy: l?.amount ?? 0, clutch: o?.balance ?? 0, variance: (o?.balance ?? 0) - (l?.amount ?? 0), missing: !o };
  });
  const off = rows.filter((r) => r.variance !== 0);
  return { asOf: date, rows, accounts: rows.length, matched: rows.length - off.length, variances: off.length, totalVariance: off.reduce((s, r) => s + Math.abs(r.variance), 0), rowIssues: n.issues.length };
}
