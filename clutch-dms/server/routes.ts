import { Router, type Request, type Response, type NextFunction } from 'express';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { all, one, run, audit, type DB } from './db.ts';
import {
  AppError, createAccount, ensureJournal, getEntry, listAccounts, listEntries, listJournals, listPeriods, postEntry,
  reverseEntry, setPeriod, updateAccount, validateEntry, DEPARTMENTS,
} from './ledger/ledger.ts';
import { dashboard, financialStatement, glInquiry, schedule, scheduleList, trialBalance } from './ledger/reports.ts';
import * as sw from './migrate/switch.ts';
import { PROFILES, type Dataset } from './migrate/profiles.ts';
import { createStore, seedPracticeStore } from './seed.ts';
import { GLOSSARY, SHORTCUTS } from '../shared/glossary.ts';
import { today } from '../shared/money.ts';

type H = (req: Request, res: Response) => unknown;
const wrap = (fn: H) => (req: Request, res: Response, next: NextFunction) => {
  try {
    const out = fn(req, res);
    if (!res.headersSent) res.json(out ?? { ok: true });
  } catch (e) { next(e); }
};

const actor = (req: Request) => String(req.header('x-clutch-user') || 'Office').slice(0, 60);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new AppError('Bad id.', 400);
  return n;
};

export function api(db: DB, samplesDir: string): Router {
  const r = Router();

  const store = (req: Request) => {
    const id = num(req.params.sid);
    const s = one<{ id: number; name: string; kind: string; legacy_system: string }>(db, 'SELECT id, name, kind, legacy_system FROM stores WHERE id = ?', id);
    if (!s) throw new AppError('Store not found.', 404);
    return s;
  };

  r.get('/meta', wrap(() => ({
    today: today(), departments: DEPARTMENTS, glossary: GLOSSARY, shortcuts: SHORTCUTS,
    datasets: PROFILES.map((p) => ({ dataset: p.dataset, name: p.name, why: p.why, required: p.requiredForGoLive, fields: p.fields.map((f) => ({ key: f.key, label: f.label, required: !!f.required })) })),
  })));

  // ---------- stores ----------
  r.get('/stores', wrap(() => all(db, `SELECT s.id, s.name, s.kind, s.legacy_system,
    (SELECT status FROM switches w WHERE w.store_id = s.id ORDER BY w.id DESC LIMIT 1) AS switch_status
    FROM stores s ORDER BY s.kind DESC, s.name`)));
  r.post('/stores', wrap((req) => {
    const name = str(req.body?.name).trim();
    if (!name) throw new AppError('Name the store.');
    const kind = req.body?.kind === 'practice' ? 'practice' : 'live';
    if (kind === 'practice') return { id: seedPracticeStore(db) };
    const id = createStore(db, name, 'live', str(req.body?.legacySystem) || 'CDK');
    audit(db, id, actor(req), 'store.create', { name });
    return { id };
  }));
  r.patch('/stores/:sid', wrap((req) => {
    const s = store(req);
    const name = str(req.body?.name).trim();
    if (name) run(db, 'UPDATE stores SET name = ? WHERE id = ?', name, s.id);
    return store(req);
  }));
  r.delete('/stores/:sid', wrap((req) => {
    const s = store(req);
    if (s.kind !== 'practice') throw new AppError('Only practice stores can be deleted here.', 403);
    run(db, 'DELETE FROM stores WHERE id = ?', s.id);
  }));

  // ---------- ledger ----------
  r.get('/stores/:sid/dashboard', wrap((req) => dashboard(db, store(req).id, str(req.query.asOf) || today())));
  r.get('/stores/:sid/accounts', wrap((req) => listAccounts(db, store(req).id)));
  r.post('/stores/:sid/accounts', wrap((req) => createAccount(db, store(req).id, req.body, actor(req))));
  r.patch('/stores/:sid/accounts/:id', wrap((req) => updateAccount(db, store(req).id, num(req.params.id), req.body, actor(req))));
  r.get('/stores/:sid/journals', wrap((req) => listJournals(db, store(req).id)));
  r.post('/stores/:sid/journals', wrap((req) => {
    const code = str(req.body?.code).trim().toUpperCase();
    if (!/^[A-Z0-9]{1,6}$/.test(code)) throw new AppError('Journal codes are 1-6 letters or digits.');
    return ensureJournal(db, store(req).id, code, str(req.body?.name).trim() || code);
  }));

  r.get('/stores/:sid/entries', wrap((req) => listEntries(db, store(req).id, {
    from: str(req.query.from) || undefined, to: str(req.query.to) || undefined, journal: str(req.query.journal) || undefined,
    search: str(req.query.q) || undefined, limit: Number(req.query.limit) || undefined,
  })));
  r.get('/stores/:sid/entries/:id', wrap((req) => getEntry(db, store(req).id, num(req.params.id))));
  r.post('/stores/:sid/entries/validate', wrap((req) => ({ errors: validateEntry(db, store(req).id, req.body).errors })));
  r.post('/stores/:sid/entries', wrap((req, res) => {
    const id = postEntry(db, store(req).id, req.body, actor(req));
    res.status(201);
    return getEntry(db, store(req).id, id);
  }));
  r.post('/stores/:sid/entries/:id/reverse', wrap((req) => {
    const id = reverseEntry(db, store(req).id, num(req.params.id), str(req.body?.date) || today(), actor(req));
    return getEntry(db, store(req).id, id);
  }));

  r.get('/stores/:sid/periods', wrap((req) => listPeriods(db, store(req).id)));
  r.post('/stores/:sid/periods/:period/:action', wrap((req) => {
    const action = req.params.action;
    if (action !== 'close' && action !== 'reopen') throw new AppError('Unknown action.', 404);
    setPeriod(db, store(req).id, String(req.params.period), action === 'close' ? 'closed' : 'open', actor(req));
    return listPeriods(db, store(req).id);
  }));

  // ---------- reports ----------
  r.get('/stores/:sid/reports/trial-balance', wrap((req) => trialBalance(db, store(req).id, str(req.query.asOf) || today(), { includeZero: req.query.zero === '1' })));
  r.get('/stores/:sid/reports/gl', wrap((req) => {
    const d = today();
    return glInquiry(db, store(req).id, str(req.query.account), str(req.query.from) || `${d.slice(0, 4)}-01-01`, str(req.query.to) || d, str(req.query.control) || undefined, { allHistory: req.query.allHistory === '1' });
  }));
  r.get('/stores/:sid/reports/schedules', wrap((req) => scheduleList(db, store(req).id, str(req.query.asOf) || today())));
  r.get('/stores/:sid/reports/schedules/:account', wrap((req) => schedule(db, store(req).id, String(req.params.account), str(req.query.asOf) || today())));
  r.get('/stores/:sid/reports/financial-statement', wrap((req) => {
    const d = today();
    return financialStatement(db, store(req).id, str(req.query.from) || `${d.slice(0, 8)}01`, str(req.query.to) || d);
  }));

  // ---------- contacts ----------
  r.get('/stores/:sid/vendors', wrap((req) => all(db, 'SELECT * FROM vendors WHERE store_id = ? ORDER BY number', store(req).id)));
  r.get('/stores/:sid/customers', wrap((req) => {
    const q = `%${str(req.query.q)}%`;
    return all(db, 'SELECT * FROM customers WHERE store_id = ? AND (number LIKE ? OR name LIKE ? OR phone LIKE ?) ORDER BY number LIMIT 1000', store(req).id, q, q, q);
  }));

  // ---------- checklist ----------
  r.get('/stores/:sid/checklist', wrap((req) => all(db, 'SELECT * FROM checklist_items WHERE store_id = ? ORDER BY offset_days, sort', store(req).id)));
  r.patch('/stores/:sid/checklist/:id', wrap((req) => {
    const s = store(req);
    const id = num(req.params.id);
    const cur = one<{ status: string; owner: string }>(db, 'SELECT status, owner FROM checklist_items WHERE id = ? AND store_id = ?', id, s.id);
    if (!cur) throw new AppError('Task not found.', 404);
    const status = ['todo', 'doing', 'done'].includes(req.body?.status) ? req.body.status : cur.status;
    const owner = typeof req.body?.owner === 'string' ? req.body.owner.slice(0, 60) : cur.owner;
    run(db, 'UPDATE checklist_items SET status = ?, owner = ? WHERE id = ?', status, owner, id);
    return one(db, 'SELECT * FROM checklist_items WHERE id = ?', id);
  }));

  // ---------- switch ----------
  r.get('/stores/:sid/switches', wrap((req) => sw.listSwitches(db, store(req).id)));
  r.post('/stores/:sid/switches', wrap((req) => sw.createSwitch(db, store(req).id, str(req.body?.cutoverDate), str(req.body?.sourceSystem) || store(req).legacy_system, actor(req))));
  r.get('/stores/:sid/switches/:wid', wrap((req) => {
    const s = store(req);
    const w = sw.getSwitch(db, s.id, num(req.params.wid));
    const files = all<{ id: number }>(db, 'SELECT id FROM switch_files WHERE switch_id = ? ORDER BY id', w.id)
      .map((f) => sw.getFileView(db, s.id, w.id, f.id))
      .map(({ preview: _p, previewLines: _l, issues, ...rest }) => ({ ...rest, firstIssue: issues[0]?.message ?? null }));
    return { ...w, files, canRollback: w.status === 'live' && sw.rollbackBlockers(db, s.id, w) === 0 };
  }));
  r.patch('/stores/:sid/switches/:wid', wrap((req) => sw.updateSwitch(db, store(req).id, num(req.params.wid), { cutoverDate: str(req.body?.cutoverDate) || undefined, sourceSystem: str(req.body?.sourceSystem) || undefined })));
  r.post('/stores/:sid/switches/:wid/files', wrap((req, res) => {
    const out = sw.addFile(db, store(req).id, num(req.params.wid), str(req.body?.filename) || 'upload.txt', str(req.body?.text), (str(req.body?.dataset) || undefined) as Dataset | undefined);
    res.status(201);
    return out;
  }));
  r.post('/stores/:sid/switches/:wid/sample-files', wrap((req) => {
    const s = store(req);
    const wid = num(req.params.wid);
    return readdirSync(samplesDir).filter((f) => !f.startsWith('.'))
      .sort().map((f) => ({ f, text: readFileSync(join(samplesDir, f), 'utf8') }))
      .filter(({ text }) => !one(db, 'SELECT 1 FROM switch_files WHERE switch_id = ? AND raw_text = ?', wid, text))
      .map(({ f, text }) => sw.addFile(db, s.id, wid, f, text));
  }));
  r.get('/stores/:sid/switches/:wid/files/:fid', wrap((req) => sw.getFileView(db, store(req).id, num(req.params.wid), num(req.params.fid))));
  r.patch('/stores/:sid/switches/:wid/files/:fid', wrap((req) => sw.updateFile(db, store(req).id, num(req.params.wid), num(req.params.fid), req.body ?? {})));
  r.delete('/stores/:sid/switches/:wid/files/:fid', wrap((req) => sw.deleteFile(db, store(req).id, num(req.params.wid), num(req.params.fid))));
  r.get('/stores/:sid/switches/:wid/account-map', wrap((req) => {
    const s = store(req);
    return sw.accountMap(db, s.id, sw.getSwitch(db, s.id, num(req.params.wid)));
  }));
  r.put('/stores/:sid/switches/:wid/account-map', wrap((req) => {
    const s = store(req);
    const wid = num(req.params.wid);
    if (!Array.isArray(req.body)) throw new AppError('Send a list of rows.');
    sw.saveAccountMap(db, s.id, wid, req.body);
    return sw.accountMap(db, s.id, sw.getSwitch(db, s.id, wid));
  }));
  r.delete('/stores/:sid/switches/:wid/account-map', wrap((req) => {
    const s = store(req);
    sw.resetAccountMap(db, s.id, num(req.params.wid));
    return sw.accountMap(db, s.id, sw.getSwitch(db, s.id, num(req.params.wid)));
  }));
  r.get('/stores/:sid/switches/:wid/check', wrap((req) => sw.check(db, store(req).id, num(req.params.wid))));
  r.post('/stores/:sid/switches/:wid/go-live', wrap((req) => sw.goLive(db, store(req).id, num(req.params.wid), actor(req))));
  r.post('/stores/:sid/switches/:wid/rollback', wrap((req) => sw.rollback(db, store(req).id, num(req.params.wid), actor(req))));
  r.post('/stores/:sid/switches/:wid/parallel', wrap((req) => sw.parallelCompare(db, store(req).id, num(req.params.wid), str(req.body?.text), str(req.body?.asOf))));

  r.get('/stores/:sid/audit', wrap((req) => all(db, 'SELECT at, actor, action, detail FROM audit_log WHERE store_id = ? ORDER BY id DESC LIMIT 200', store(req).id)));

  r.use((_req: Request, _res: Response, next: NextFunction) => next(new AppError('Not found.', 404)));
  r.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) { res.status(err.status).json({ error: err.message, details: err.details }); return; }
    if (err instanceof SyntaxError) { res.status(400).json({ error: 'The request was not valid JSON.' }); return; }
    const status = (err as { status?: number }).status;
    if (status === 413) { res.status(413).json({ error: 'That file is too large to upload in one piece (limit 200 MB).' }); return; }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Nothing was posted.' });
  });
  return r;
}
