import { readReport } from '../readReport.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.ts';
import { href, type Route } from '../router.ts';
import {
  Dialog, downloadCsv, dollars, Empty, ErrorBox, errMsg, ExportButton, Loading, Money, PageHead, Pill, StatusIcon,
  TYPE_LABEL, useApp, useLoad, type Tone,
} from '../ui.tsx';

interface SwitchRow { id: number; source_system: string; cutover_date: string; status: 'draft' | 'live'; went_live_at: string | null; went_live_by: string | null; conversion_entry_id: number | null }
interface FileInfo {
  id: number; filename: string; dataset: string; datasetName: string; format: string | null; headers: string[];
  mapping: Record<string, number | null>; fields: { key: string; label: string; required: boolean; kind: string }[]; amountMode: string | null;
  rows: number; skipped: number; records: number; errors: number; warnings: number; firstIssue?: string | null;
  preview?: string[][]; previewLines?: number[]; issues?: { level: string; line?: number; message: string }[]; parseError?: string | null; confidence?: number;
}
interface SwitchDetail extends SwitchRow { files: FileInfo[]; canRollback: boolean }
interface MapRow { legacy: string; legacyName: string; action: 'keep' | 'map' | 'ignore'; target: string; name: string; type: string | null; typeGuessed: boolean; department: string; scheduled: boolean; inChart: boolean; tbBalance: number; existing: boolean; existingName?: string; customized: boolean }
interface CheckSection { key: string; title: string; status: Tone; summary: string; details?: string[] }
interface Check { ready: boolean; sections: CheckSection[]; ties: { account: string; name: string; gl: number; scheduled: number; variance: number; items: number; hasItems: boolean }[]; conversion: { lines: number; debits: number }; counts: Record<string, number>; switch: SwitchRow }

const STEPS = [
  { key: 'files', label: 'Bring your files' },
  { key: 'columns', label: 'Check columns' },
  { key: 'accounts', label: 'Match accounts' },
  { key: 'tieout', label: 'Tie out' },
  { key: 'golive', label: 'Go live' },
  { key: 'parallel', label: 'Parallel month' },
];

function lastMonthEnd(today: string) {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
}

export function SwitchCenter({ route }: { route: Route }) {
  const { store } = useApp();
  const list = useLoad(() => api<SwitchRow[]>(`/stores/${store.id}/switches`), [store.id]);
  if (list.error) return <div className="page"><ErrorBox error={list.error} /></div>;
  if (!list.data) return <div className="page"><Loading /></div>;
  const current = list.data[0];
  if (!current) return <StartSwitch onStarted={list.reload} />;
  return <SwitchWorkspace sw={current} step={route.path[1] ?? (current.status === 'live' ? 'golive' : 'files')} />;
}

function StartSwitch({ onStarted }: { onStarted: () => void }) {
  const { store, meta, toast, reloadStores } = useApp();
  const [date, setDate] = useState(lastMonthEnd(meta.today));
  const [source, setSource] = useState(store.legacy_system || 'CDK');
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    try {
      await api(`/stores/${store.id}/switches`, { body: { cutoverDate: date, sourceSystem: source } });
      toast('Switch started. Bring your files in.');
      reloadStores(); onStarted();
    } catch (e) { setErr(errMsg(e).message); }
  };
  return (
    <div className="page narrow">
      <PageHead title="Switch Center" sub={`Bring ${store.name}'s books over from ${source} and prove they tie out before anyone relies on them.`} />
      <ol className="how">
        {[
          ['Bring your files', 'Export from the old system and drop the files here as they are. Fixed-width reports, CSV, tab-delimited: all fine.'],
          ['Check columns', 'Clutch matches the columns for you. Glance at the preview, fix anything it guessed wrong.'],
          ['Match accounts', 'Your account numbers come over as they are. Combine or renumber only if you want to.'],
          ['Tie out', 'The trial balance must balance and every schedule is checked against the GL, to the penny.'],
          ['Go live', 'One balanced opening entry, history kept searchable. Roll back any time before live work starts.'],
          ['Parallel month', 'Compare the old system\'s month-end trial balance with Clutch\'s, account by account.'],
        ].map(([t, d], i) => <li key={t}><span className="how-n">{i + 1}</span><div><strong>{t}</strong><p>{d}</p></div></li>)}
      </ol>
      <section className="card">
        <h2>Start the switch</h2>
        <ErrorBox error={err} />
        <div className="row-fields">
          <label className="field"><span>Cutover date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            <small>The date of the trial balance you bring over. A month end is easiest.</small></label>
          <label className="field"><span>Switching from</span>
            <select value={source} onChange={(e) => setSource(e.target.value)}><option>CDK</option><option>Reynolds</option><option>Dealertrack</option><option>Other</option></select>
          </label>
        </div>
        <button className="btn primary" onClick={start}>Start the switch</button>
      </section>
    </div>
  );
}

function SwitchWorkspace({ sw, step }: { sw: SwitchRow; step: string }) {
  const { store } = useApp();
  const detail = useLoad(() => api<SwitchDetail>(`/stores/${store.id}/switches/${sw.id}`), [store.id, sw.id, step]);
  const check = useLoad(() => api<Check>(`/stores/${store.id}/switches/${sw.id}/check`), [store.id, sw.id, step]);
  const d = detail.data;
  const reload = () => { detail.reload(); check.reload(); };

  const stepTone = (k: string): Tone => {
    const c = check.data;
    if (!c || !d) return 'skip';
    const sec = (key: string) => c.sections.find((s) => s.key === key)?.status ?? 'skip';
    switch (k) {
      case 'files': return d.files.length ? sec('files') : 'skip';
      case 'columns': return !d.files.length ? 'skip' : d.files.some((f) => f.errors) ? 'warn' : 'pass';
      case 'accounts': return !d.files.length ? 'skip' : sec('accounts');
      case 'tieout': return d.status === 'live' ? 'pass' : !d.files.length ? 'skip' : c.ready ? (c.sections.some((s) => s.status === 'warn') ? 'warn' : 'pass') : 'fail';
      case 'golive': return d.status === 'live' ? 'pass' : 'skip';
      default: return 'skip';
    }
  };

  return (
    <div className="page">
      <PageHead
        title="Switch Center"
        sub={<>From {sw.source_system} · cutover {sw.cutover_date} · {d?.status === 'live' ? <Pill tone="pass">Live since {d.went_live_at?.slice(0, 10)}</Pill> : <Pill tone="info">Not live yet</Pill>}</>}
      />
      <nav className="stepper" aria-label="Switch steps">
        {STEPS.map((s, i) => (
          <a key={s.key} href={href(`switch/${s.key}`)} className={step === s.key ? 'active' : ''} aria-current={step === s.key ? 'step' : undefined}>
            <StatusIcon tone={stepTone(s.key)} />
            <span className="step-n">{i + 1}</span>{s.label}
          </a>
        ))}
      </nav>
      <ErrorBox error={detail.error || check.error} />
      {!d ? <Loading /> : (
        <>
          {step === 'files' && <FilesStep d={d} reload={reload} />}
          {step === 'columns' && <ColumnsStep d={d} reload={reload} />}
          {step === 'accounts' && <AccountsStep d={d} reload={reload} />}
          {step === 'tieout' && (check.data ? <TieOutStep c={check.data} reload={reload} /> : <Loading what="Checking" />)}
          {step === 'golive' && (check.data ? <GoLiveStep d={d} c={check.data} reload={reload} /> : <Loading what="Checking" />)}
          {step === 'parallel' && <ParallelStep d={d} />}
        </>
      )}
    </div>
  );
}

// ---------- 1. files ----------

function FilesStep({ d, reload }: { d: SwitchDetail; reload: () => void }) {
  const { store, meta, toast } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const live = d.status === 'live';

  const upload = async (files: FileList | File[]) => {
    const errs: string[] = [];
    const read: FileInfo[] = [];
    for (const f of Array.from(files)) {
      setBusy(`Reading ${f.name}`);
      try {
        const text = await readReport(f);
        read.push(await api<FileInfo>(`/stores/${store.id}/switches/${d.id}/files`, { body: { filename: f.name, text } }));
      } catch (e) { errs.push(errMsg(e).message); }
    }
    if (read.length === 1) toast(`${read[0].filename}: read as ${read[0].datasetName}, ${read[0].records.toLocaleString()} rows.`);
    else if (read.length) toast(`${read.length} files read. Check what each one is below.`);
    setBusy(null); setErrors(errs); reload();
  };
  const samples = async () => {
    setBusy('Loading sample files');
    try { await api(`/stores/${store.id}/switches/${d.id}/sample-files`, { method: 'POST' }); toast('Sample files loaded.'); }
    catch (e) { setErrors([errMsg(e).message]); }
    setBusy(null); reload();
  };
  const setDataset = async (f: FileInfo, dataset: string) => {
    try { await api(`/stores/${store.id}/switches/${d.id}/files/${f.id}`, { method: 'PATCH', body: { dataset } }); reload(); }
    catch (e) { toast(errMsg(e).message, 'err'); }
  };
  const remove = async (f: FileInfo) => {
    try { await api(`/stores/${store.id}/switches/${d.id}/files/${f.id}`, { method: 'DELETE' }); reload(); }
    catch (e) { toast(errMsg(e).message, 'err'); }
  };

  return (
    <div className="step-body">
      <div className="split">
        <div>
          {!live && (
            <div
              className={`drop ${drag ? 'over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files.length) upload(e.dataTransfer.files); }}
            >
              <strong>Drop your export files here</strong>
              <p>Reports printed to file, CSV, or tab-delimited. Don't clean them up first; Clutch skips page headers, dashed lines and totals.</p>
              <div className="drop-actions">
                <button className="btn primary" onClick={() => input.current?.click()} disabled={!!busy}>Choose files</button>
                <button className="btn ghost" onClick={samples} disabled={!!busy}>Use sample files</button>
              </div>
              <input ref={input} type="file" multiple hidden accept=".txt,.csv,.tsv,.prn,.dat,.lst,.rpt,text/*" onChange={(e) => e.target.files && upload(e.target.files)} />
              {busy && <div className="loading">{busy}…</div>}
            </div>
          )}
          {errors.map((e) => <ErrorBox key={e} error={e} />)}

          {d.files.length > 0 && (
            <table className="grid files">
              <thead><tr><th>File</th><th>What it is</th><th className="num">Rows</th><th>Status</th>{!live && <th />}</tr></thead>
              <tbody>
                {d.files.map((f) => (
                  <tr key={f.id}>
                    <td><a href={href('switch/columns', { file: f.id })}>{f.filename}</a><div className="muted small">{f.format ? `${f.format === 'fixed' ? 'Fixed-width report' : f.format.toUpperCase()}${f.skipped ? `, ${f.skipped} header/total lines skipped` : ''}` : 'Unreadable'}</div></td>
                    <td>
                      <select value={f.dataset} disabled={live} onChange={(e) => setDataset(f, e.target.value)} aria-label={`Type of ${f.filename}`}>
                        {meta.datasets.map((x) => <option key={x.dataset} value={x.dataset}>{x.name}</option>)}
                      </select>
                    </td>
                    <td className="num">{f.records.toLocaleString()}</td>
                    <td>{f.errors ? <Pill tone="fail">{f.errors} problem{f.errors === 1 ? '' : 's'}</Pill> : f.warnings ? <Pill tone="warn">{f.warnings} note{f.warnings === 1 ? '' : 's'}</Pill> : <Pill tone="pass">Read cleanly</Pill>}
                      {f.errors > 0 && f.firstIssue && <div className="small muted">{f.firstIssue}</div>}</td>
                    {!live && <td><button className="btn link danger" onClick={() => remove(f)} aria-label={`Remove ${f.filename}`}>Remove</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <aside className="card soft">
          <h3>What to export</h3>
          <ul className="checklist">
            {meta.datasets.map((x) => {
              const have = d.files.some((f) => f.dataset === x.dataset);
              return (
                <li key={x.dataset} className={have ? 'have' : ''}>
                  <StatusIcon tone={have ? 'pass' : x.required ? 'fail' : 'skip'} />
                  <div><strong>{x.name}</strong> {x.required ? <span className="req">required</span> : <span className="muted small">optional</span>}<p>{x.why}</p></div>
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
      <div className="step-nav"><span /><a className="btn primary" href={href('switch/columns')}>Next: check columns</a></div>
    </div>
  );
}

// ---------- 2. columns ----------

function ColumnsStep({ d, reload }: { d: SwitchDetail; reload: () => void }) {
  const { store, toast } = useApp();
  const params = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const [fileId, setFileId] = useState<number | undefined>(Number(params.get('file')) || d.files[0]?.id);
  const view = useLoad(() => (fileId ? api<FileInfo>(`/stores/${store.id}/switches/${d.id}/files/${fileId}`) : Promise.resolve(undefined)), [fileId, d.id]);
  const f = view.data;
  const live = d.status === 'live';

  if (!d.files.length) return <Empty title="No files yet."><a href={href('switch/files')}>Bring your files in first.</a></Empty>;

  const setMap = async (key: string, col: string) => {
    if (!f) return;
    const mapping = { ...f.mapping, [key]: col === '' ? null : Number(col) };
    if (key === 'amount' && col !== '') { mapping.debit = null; mapping.credit = null; }
    if ((key === 'debit' || key === 'credit') && col !== '') mapping.amount = null;
    try { view.setData(await api<FileInfo>(`/stores/${store.id}/switches/${d.id}/files/${f.id}`, { method: 'PATCH', body: { mapping } })); reload(); }
    catch (e) { toast(errMsg(e).message, 'err'); }
  };
  const mappedCols = new Map<number, string>();
  if (f) for (const fd of f.fields) { const c = f.mapping[fd.key]; if (c != null) mappedCols.set(c, fd.label); }

  return (
    <div className="step-body cols">
      <nav className="file-tabs" aria-label="Files">
        {d.files.map((x) => (
          <button key={x.id} className={x.id === fileId ? 'active' : ''} onClick={() => setFileId(x.id)}>
            <StatusIcon tone={x.errors ? 'fail' : x.warnings ? 'warn' : 'pass'} />
            <span><strong>{x.datasetName}</strong><small>{x.filename}</small></span>
          </button>
        ))}
      </nav>
      <div>
        {view.error && <ErrorBox error={view.error} />}
        {!f ? <Loading /> : f.parseError ? <ErrorBox error={f.parseError} /> : (
          <>
            <section className="card">
              <h2>{f.datasetName}: which column is which?</h2>
              <p className="muted">Clutch matched these from the column titles in your file. Change any that are wrong.{f.amountMode && ' Use either one signed amount column, or Debit and Credit.'}</p>
              <div className="map-grid">
                {f.fields.map((fd) => (
                  <label key={fd.key} className="field">
                    <span>{fd.label}{fd.required && <span className="req"> required</span>}</span>
                    <select value={f.mapping[fd.key] ?? ''} disabled={live} onChange={(e) => setMap(fd.key, e.target.value)} className={fd.required && f.mapping[fd.key] == null ? 'invalid' : ''}>
                      <option value="">(not in this file)</option>
                      {f.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h3>Preview <span className="muted small">first {f.preview?.length} of {f.rows.toLocaleString()} rows{f.skipped ? `; ${f.skipped} page-header, rule and total lines skipped` : ''}</span></h3>
              <div className="scroll-x">
                <table className="grid preview">
                  <thead>
                    <tr><th className="muted">Line</th>{f.headers.map((h, i) => <th key={i} className={mappedCols.has(i) ? 'mapped' : 'unmapped'}>{h}<div className="maps-to">{mappedCols.get(i) ?? 'not used'}</div></th>)}</tr>
                  </thead>
                  <tbody>
                    {f.preview?.map((r, i) => (
                      <tr key={i}><td className="muted">{f.previewLines?.[i]}</td>{r.map((c, j) => <td key={j} className={mappedCols.has(j) ? '' : 'unmapped'}>{c}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            {f.issues && f.issues.length > 0 && (
              <section>
                <h3>Notes on this file ({f.errors} problem{f.errors === 1 ? '' : 's'}, {f.warnings} note{f.warnings === 1 ? '' : 's'})</h3>
                <ul className="issues">
                  {f.issues.slice(0, 50).map((i, k) => <li key={k} className={i.level}><StatusIcon tone={i.level === 'error' ? 'fail' : 'warn'} />{i.line ? <span className="muted">Line {i.line}: </span> : null}{i.message}</li>)}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      <div className="step-nav wide"><a className="btn ghost" href={href('switch/files')}>Back</a><a className="btn primary" href={href('switch/accounts')}>Next: match accounts</a></div>
    </div>
  );
}

// ---------- 3. accounts ----------

function AccountsStep({ d, reload }: { d: SwitchDetail; reload: () => void }) {
  const { store, meta, toast } = useApp();
  const map = useLoad(() => api<MapRow[]>(`/stores/${store.id}/switches/${d.id}/account-map`), [d.id]);
  const [edits, setEdits] = useState<Record<string, Partial<MapRow>>>({});
  const [filter, setFilter] = useState<'all' | 'review' | 'changed'>('all');
  const [q, setQ] = useState('');
  const live = d.status === 'live';

  const rows = useMemo(() => (map.data ?? []).map((r) => ({ ...r, ...edits[r.legacy] })), [map.data, edits]);
  const shown = rows.filter((r) => {
    if (q && !`${r.legacy} ${r.legacyName} ${r.target} ${r.name}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'review') return !r.type || r.typeGuessed || !r.inChart;
    if (filter === 'changed') return r.action !== 'keep' || r.customized || edits[r.legacy];
    return true;
  });
  const reviewCount = rows.filter((r) => !r.type || r.typeGuessed || !r.inChart).length;
  const dirty = Object.keys(edits).length;

  const edit = (legacy: string, patch: Partial<MapRow>) => setEdits((e) => ({ ...e, [legacy]: { ...e[legacy], ...patch } }));
  const save = async () => {
    const body = Object.keys(edits).map((k) => rows.find((r) => r.legacy === k)!).map((r) => ({
      legacy: r.legacy, action: r.action, target: r.action === 'keep' ? r.legacy : r.target, name: r.name, type: r.type, department: r.department, scheduled: r.scheduled,
    }));
    try { map.setData(await api<MapRow[]>(`/stores/${store.id}/switches/${d.id}/account-map`, { method: 'PUT', body })); setEdits({}); toast('Account matches saved.'); reload(); }
    catch (e) { toast(errMsg(e).message, 'err'); }
  };
  const reset = async () => {
    try { map.setData(await api<MapRow[]>(`/stores/${store.id}/switches/${d.id}/account-map`, { method: 'DELETE' })); setEdits({}); reload(); }
    catch (e) { toast(errMsg(e).message, 'err'); }
  };

  if (map.error) return <ErrorBox error={map.error} />;
  if (!map.data) return <Loading />;
  if (!map.data.length) return <Empty title="No accounts yet."><a href={href('switch/files')}>Add your chart of accounts and trial balance first.</a></Empty>;

  return (
    <div className="step-body">
      <div className="toolbar">
        <div className="seg" role="group" aria-label="Show">
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All {rows.length}</button>
          <button className={filter === 'review' ? 'on' : ''} onClick={() => setFilter('review')}>Needs a look {reviewCount}</button>
          <button className={filter === 'changed' ? 'on' : ''} onClick={() => setFilter('changed')}>Changed</button>
        </div>
        <input className="search" placeholder="Find an account" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an account" />
        <span className="grow" />
        {!live && <button className="btn ghost" onClick={reset}>Reset to defaults</button>}
        {!live && <button className="btn primary" disabled={!dirty} onClick={save}>{dirty ? `Save ${dirty} change${dirty === 1 ? '' : 's'}` : 'Saved'}</button>}
      </div>
      <p className="muted">Every account keeps its number unless you change it. To combine accounts, set “Move to” on each one with the same Clutch number.</p>
      <div className="scroll-x">
        <table className="grid accounts-map">
          <thead><tr><th>Old account</th><th className="num">Balance at cutover</th><th>Bring over as</th><th>Clutch #</th><th>Name</th><th>Type</th><th>Department</th><th title="Requires a control number on every line">Schedule</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.legacy} className={edits[r.legacy] ? 'dirty' : ''}>
                <td><strong className="acct">{r.legacy}</strong><div className="small muted">{r.legacyName}{!r.inChart && <> · <span className="warn-text">not in chart</span></>}</div></td>
                <td className="num"><Money cents={r.tbBalance} blankZero drcr /></td>
                <td>
                  <select value={r.action} disabled={live} onChange={(e) => edit(r.legacy, { action: e.target.value as MapRow['action'], target: e.target.value === 'keep' ? r.legacy : r.target })} aria-label={`What to do with ${r.legacy}`}>
                    <option value="keep">Keep number</option><option value="map">Move to…</option><option value="ignore">Don't bring over</option>
                  </select>
                </td>
                <td>{r.action === 'map' ? <input className="acct-input" value={r.target} disabled={live} onChange={(e) => edit(r.legacy, { target: e.target.value.trim() })} aria-label={`New number for ${r.legacy}`} /> : r.action === 'keep' ? <span className="acct">{r.legacy}</span> : <span className="muted">—</span>}</td>
                <td><input value={r.name} disabled={live || r.action === 'ignore'} onChange={(e) => edit(r.legacy, { name: e.target.value })} aria-label={`Name for ${r.legacy}`} /></td>
                <td>
                  <select value={r.type ?? ''} disabled={live || r.action === 'ignore'} onChange={(e) => edit(r.legacy, { type: e.target.value, typeGuessed: false })} className={!r.type ? 'invalid' : r.typeGuessed ? 'guessed' : ''} aria-label={`Type for ${r.legacy}`}>
                    <option value="">Pick…</option>
                    {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  {r.typeGuessed && r.type && <div className="small warn-text">guessed from number</div>}
                </td>
                <td>
                  <select value={r.department} disabled={live || r.action === 'ignore'} onChange={(e) => edit(r.legacy, { department: e.target.value })} aria-label={`Department for ${r.legacy}`}>
                    <option value="">—</option>
                    {[...new Set([...meta.departments, r.department].filter(Boolean))].map((x) => <option key={x}>{x}</option>)}
                  </select>
                </td>
                <td className="center"><input type="checkbox" checked={r.scheduled} disabled={live || r.action === 'ignore'} onChange={(e) => edit(r.legacy, { scheduled: e.target.checked })} aria-label={`${r.legacy} is scheduled`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="step-nav"><a className="btn ghost" href={href('switch/columns')}>Back</a><a className="btn primary" href={href('switch/tieout')} onClick={(e) => { if (dirty) { e.preventDefault(); toast('Save your changes first.', 'err'); } }}>Next: tie out</a></div>
    </div>
  );
}

// ---------- 4. tie out ----------

function TieOutStep({ c, reload }: { c: Check; reload: () => void }) {
  return (
    <div className="step-body">
      <div className={`verdict ${c.ready ? 'ok' : 'no'}`}>
        <StatusIcon tone={c.ready ? 'pass' : 'fail'} />
        <div>
          <strong>{c.switch.status === 'live' ? 'This switch is live.' : c.ready ? 'Ready to go live.' : 'Not ready yet.'}</strong>
          <p>{c.ready ? 'Everything required ties out. Items marked “needs a look” won\'t block go-live, but read them.' : 'Fix the items marked “must fix” below, then check again.'}</p>
        </div>
        <button className="btn ghost" onClick={reload}>Check again</button>
      </div>
      <ul className="sections">
        {c.sections.map((s) => (
          <li key={s.key} className={s.status}>
            <StatusIcon tone={s.status} />
            <div>
              <strong>{s.title}</strong>
              <p>{s.summary}</p>
              {s.details && s.details.length > 0 && <ul className="details">{s.details.map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          </li>
        ))}
      </ul>
      {c.ties.length > 0 && (
        <section>
          <div className="section-head">
            <h3>Schedules against the GL</h3>
            <ExportButton onClick={() => downloadCsv('schedule-tie-out.csv', ['Account', 'Name', 'GL balance', 'Schedule total', 'Difference', 'Items'], c.ties.map((t) => [t.account, t.name, dollars(t.gl), dollars(t.scheduled), dollars(t.variance), t.items]))} />
          </div>
          <table className="grid">
            <thead><tr><th>Account</th><th className="num">GL balance</th><th className="num">Schedule total</th><th className="num">Difference</th><th className="num">Items</th><th /></tr></thead>
            <tbody>
              {c.ties.map((t) => (
                <tr key={t.account} className={t.variance && t.hasItems ? 'row-warn' : ''}>
                  <td><strong className="acct">{t.account}</strong> {t.name}</td>
                  <td className="num"><Money cents={t.gl} drcr /></td>
                  <td className="num">{t.hasItems ? <Money cents={t.scheduled} drcr /> : <span className="muted">no items</span>}</td>
                  <td className="num">{t.hasItems ? (t.variance ? <Money cents={t.variance} className="strong" /> : <span className="ok-text">ties</span>) : t.gl ? <span className="muted">opens as OPENING</span> : ''}</td>
                  <td className="num">{t.items}</td>
                  <td><StatusIcon tone={!t.hasItems ? (t.gl ? 'warn' : 'pass') : t.variance ? 'warn' : 'pass'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <div className="step-nav"><a className="btn ghost" href={href('switch/accounts')}>Back</a><a className={`btn primary ${c.ready ? '' : 'disabled'}`} href={href('switch/golive')}>Next: go live</a></div>
    </div>
  );
}

// ---------- 5. go live ----------

function GoLiveStep({ d, c, reload }: { d: SwitchDetail; c: Check; reload: () => void }) {
  const { store, toast, reloadStores } = useApp();
  const [confirm, setConfirm] = useState<'live' | 'rollback' | null>(null);
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState<{ message: string; details?: unknown } | null>(null);
  const [busy, setBusy] = useState(false);

  const doLive = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api<{ lines: number; accountsCreated: number; history: number }>(`/stores/${store.id}/switches/${d.id}/go-live`, { method: 'POST' });
      toast(`Live. ${r.lines} opening lines posted, ${r.history.toLocaleString()} history lines kept.`);
      setConfirm(null); reloadStores(); reload();
    } catch (e) { setErr(errMsg(e)); setConfirm(null); }
    setBusy(false);
  };
  const doRollback = async () => {
    setBusy(true); setErr(null);
    try { await api(`/stores/${store.id}/switches/${d.id}/rollback`, { method: 'POST' }); toast('Rolled back. Your files are still here.'); setConfirm(null); reloadStores(); reload(); }
    catch (e) { setErr(errMsg(e)); setConfirm(null); }
    setBusy(false);
  };

  if (d.status === 'live') {
    return (
      <div className="step-body">
        <div className="verdict ok">
          <StatusIcon tone="pass" />
          <div><strong>{store.name} is live on Clutch.</strong><p>Went live {d.went_live_at} by {d.went_live_by}. Opening balances are dated {d.cutover_date}, and the months the old system owns are closed.</p></div>
        </div>
        <ErrorBox error={err?.message} details={err?.details} />
        <div className="next-cards">
          <a className="card link" href={href('tb', { asOf: d.cutover_date })}><strong>Trial balance at cutover</strong><p>Should match the old system to the penny.</p></a>
          <a className="card link" href={href('schedules', { asOf: d.cutover_date })}><strong>Schedules</strong><p>Open items by control number. Clear anything under UNRECONCILED.</p></a>
          <a className="card link" href={href('entries', { id: d.conversion_entry_id ?? '' })}><strong>Opening entry</strong><p>One balanced entry with every opening line.</p></a>
          <a className="card link" href={href('switch/parallel')}><strong>Parallel month</strong><p>Compare the old system's next month-end with Clutch.</p></a>
        </div>
        <section className="card soft">
          <h3>Roll back</h3>
          {d.canRollback
            ? <><p>Nobody has posted live work yet, so you can undo this switch completely, fix your files, and go live again.</p><button className="btn danger" onClick={() => setConfirm('rollback')}>Roll back the switch</button></>
            : <p className="muted">Entries have been posted since going live, so roll back is off. Correct opening balances with a journal entry.</p>}
        </section>
        {confirm === 'rollback' && (
          <Dialog title="Roll back the switch?" onClose={() => setConfirm(null)} actions={<><button className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn danger" disabled={busy} onClick={doRollback}>Roll back</button></>}>
            <p>This removes the opening entry, the accounts the switch created, imported history, vendors and customers, and reopens the locked months. Your uploaded files and account matches stay.</p>
          </Dialog>
        )}
      </div>
    );
  }

  return (
    <div className="step-body narrow">
      <ErrorBox error={err?.message} details={Array.isArray(err?.details) ? (err!.details as CheckSection[]).map((s) => `${s.title}: ${s.summary}`) : undefined} />
      {!c.ready ? (
        <div className="verdict no"><StatusIcon tone="fail" /><div><strong>Not ready yet.</strong><p>The tie-out has items that must be fixed first. <a href={href('switch/tieout')}>See the tie-out.</a></p></div></div>
      ) : (
        <section className="card">
          <h2>Go live as of {d.cutover_date}</h2>
          <p>In one step, Clutch will:</p>
          <ul className="plain">
            <li>Create your accounts with the numbers you matched.</li>
            <li>Post one balanced opening entry: {c.conversion.lines.toLocaleString()} lines, <Money cents={c.conversion.debits} /> each side, broken out by control number on scheduled accounts.</li>
            {c.counts.gl > 0 && <li>Keep {c.counts.gl.toLocaleString()} lines of GL history searchable in GL inquiry.</li>}
            {(c.counts.vendors > 0 || c.counts.customers > 0) && <li>Load {c.counts.vendors.toLocaleString()} vendors and {c.counts.customers.toLocaleString()} customers.</li>}
            <li>Close every month through {d.cutover_date.slice(0, 7)} so nothing posts into the old system's months by mistake.</li>
          </ul>
          <p className="muted">You can roll all of this back until someone posts live work.</p>
          <button className="btn primary big" onClick={() => setConfirm('live')}>Go live</button>
        </section>
      )}
      {confirm === 'live' && (
        <Dialog title={`Go live for ${store.name}?`} onClose={() => setConfirm(null)} actions={<><button className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" disabled={busy || typed.trim().toUpperCase() !== 'GO LIVE'} onClick={doLive}>{busy ? 'Going live…' : 'Go live'}</button></>}>
          <p>Opening balances post as of <strong>{d.cutover_date}</strong>. Type <strong>GO LIVE</strong> to confirm.</p>
          <label className="field"><span>Confirm</span><input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="GO LIVE" /></label>
        </Dialog>
      )}
    </div>
  );
}

// ---------- 6. parallel ----------

interface Compare { asOf: string; rows: { account: string; name: string; legacyAccounts: string[]; legacy: number; clutch: number; variance: number; missing: boolean }[]; accounts: number; matched: number; variances: number; totalVariance: number }

function ParallelStep({ d }: { d: SwitchDetail }) {
  const { store, meta } = useApp();
  const [asOf, setAsOf] = useState(lastMonthEnd(meta.today) > d.cutover_date ? lastMonthEnd(meta.today) : d.cutover_date);
  const [result, setResult] = useState<Compare | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [onlyOff, setOnlyOff] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setResult(null), [asOf]);

  if (d.status !== 'live') return <Empty title="Go live first.">The parallel month compares Clutch with the old system after you go live.</Empty>;

  const compare = async (file: File) => {
    setErr(null);
    try { setResult(await api<Compare>(`/stores/${store.id}/switches/${d.id}/parallel`, { body: { text: await readReport(file), asOf } })); }
    catch (e) { setErr(errMsg(e).message); }
  };
  const rows = result ? (onlyOff ? result.rows.filter((r) => r.variance) : result.rows) : [];

  return (
    <div className="step-body">
      <section className="card">
        <h2>Compare a month-end with the old system</h2>
        <p className="muted">Run the trial balance in the old system for the same date, export it, and drop it here. Clutch maps it through your account matches and compares every account.</p>
        <div className="row-fields">
          <label className="field"><span>Trial balance date</span><input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></label>
          <button className="btn primary" onClick={() => input.current?.click()}>Choose the old system's trial balance</button>
          <input ref={input} type="file" hidden accept=".txt,.csv,.tsv,.prn,text/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) compare(f); e.target.value = ''; }} />
        </div>
        <ErrorBox error={err} />
      </section>
      {result && (
        <section>
          <div className={`verdict ${result.variances ? 'no' : 'ok'}`}>
            <StatusIcon tone={result.variances ? 'warn' : 'pass'} />
            <div>
              <strong>{result.variances ? `${result.variances} of ${result.accounts} accounts differ.` : `All ${result.accounts} accounts match to the penny.`}</strong>
              <p>{result.variances ? <>Total difference <Money cents={result.totalVariance} />. Usually entries posted in one system but not the other.</> : `As of ${result.asOf}, Clutch and the old system agree.`}</p>
            </div>
          </div>
          <div className="toolbar">
            <label className="check"><input type="checkbox" checked={onlyOff} onChange={(e) => setOnlyOff(e.target.checked)} /> Only accounts that differ</label>
            <span className="grow" />
            <ExportButton onClick={() => downloadCsv(`parallel-${result.asOf}.csv`, ['Account', 'Name', 'Old system', 'Clutch', 'Difference'], result.rows.map((r) => [r.account, r.name, dollars(r.legacy), dollars(r.clutch), dollars(r.variance)]))} />
          </div>
          <table className="grid">
            <thead><tr><th>Account</th><th className="num">Old system</th><th className="num">Clutch</th><th className="num">Difference</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.account} className={r.variance ? 'row-warn' : ''}>
                  <td><a className="acct" href={href('gl', { account: r.account, from: d.cutover_date, to: result.asOf })}>{r.account}</a> {r.name}{r.legacyAccounts.length > 1 && <span className="muted small"> (old {r.legacyAccounts.join(' + ')})</span>}{r.missing && <span className="warn-text small"> not in Clutch</span>}</td>
                  <td className="num"><Money cents={r.legacy} drcr blankZero /></td>
                  <td className="num"><Money cents={r.clutch} drcr blankZero /></td>
                  <td className="num">{r.variance ? <Money cents={r.variance} className="strong" /> : <span className="ok-text">✓</span>}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={4} className="muted">No differences.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
      <p className="muted small">Want to see the books? <a href={href('tb', { asOf })}>Trial balance as of {asOf}</a></p>
    </div>
  );
}
