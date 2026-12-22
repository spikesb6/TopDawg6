import { useState } from 'react';
import { api, qs } from '../api.ts';
import { go, href, type Route } from '../router.ts';
import { Dialog, downloadCsv, dollars, Empty, ErrorBox, errMsg, ExportButton, Loading, Money, PageHead, Pill, PrintButton, monthStart, useApp, useLoad } from '../ui.tsx';

interface EntryRow { id: number; date: string; journal_code: string; reference: string; description: string; source: string; posted_by: string; posted_at: string; reverses_entry_id: number | null; reversed_by_entry_id: number | null; total: number }
interface EntryDetail extends EntryRow { lines: { id: number; account_number: string; account_name: string; control: string; memo: string; amount: number }[] }

export function Entries({ route }: { route: Route }) {
  const { store, meta } = useApp();
  const q = route.query;
  const from = q.from ?? monthStart(meta.today);
  const to = q.to ?? meta.today;
  const set = (patch: Record<string, string>) => go('entries', { ...q, ...patch });
  const list = useLoad(() => api<EntryRow[]>(`/stores/${store.id}/entries${qs({ from: q.id ? undefined : from, to: q.id ? undefined : to, journal: q.journal, q: q.q })}`), [store.id, from, to, q.journal, q.q, q.id]);
  const journals = useLoad(() => api<{ code: string; name: string }[]>(`/stores/${store.id}/journals`), [store.id]);
  const [search, setSearch] = useState(q.q ?? '');

  return (
    <div className="page">
      <PageHead title="Entries" sub="Every posting, who made it and when. Review the day's work here." actions={<>
        <ExportButton onClick={() => list.data && downloadCsv(`entries-${from}-to-${to}.csv`, ['Entry', 'Date', 'Journal', 'Reference', 'Description', 'Amount', 'Posted by', 'Posted at'], list.data.map((e) => [e.id, e.date, e.journal_code, e.reference, e.description, dollars(e.total), e.posted_by, e.posted_at]))} />
        <PrintButton />
      </>} />
      <div className="toolbar">
        <label className="field inline"><span>From</span><input type="date" value={from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
        <label className="field inline"><span>To</span><input type="date" value={to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
        <label className="field inline"><span>Journal</span>
          <select value={q.journal ?? ''} onChange={(e) => set({ journal: e.target.value })}>
            <option value="">All</option>
            {journals.data?.map((j) => <option key={j.code} value={j.code}>{j.code} {j.name}</option>)}
          </select>
        </label>
        <form onSubmit={(e) => { e.preventDefault(); set({ q: search }); }} className="inline-form">
          <input className="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Reference, control #, memo, entry #" aria-label="Search entries" />
        </form>
        <a className="btn ghost" href={href('entries', { from: meta.today, to: meta.today })}>Today</a>
      </div>
      <div className="split wide-left">
        <div>
          <ErrorBox error={list.error} />
          {!list.data ? <Loading /> : !list.data.length ? <Empty title="No entries match." /> : (
            <table className="grid clickable">
              <thead><tr><th>#</th><th>Date</th><th>Jrnl</th><th>Reference</th><th>Description</th><th className="num">Amount</th><th>Posted by</th></tr></thead>
              <tbody>
                {list.data.map((e) => (
                  <tr key={e.id} className={String(e.id) === q.id ? 'selected' : ''} onClick={() => set({ id: String(e.id) })}>
                    <td><a href={href('entries', { ...q, id: e.id })} onClick={(ev) => ev.stopPropagation()}>{e.id}</a></td>
                    <td className="d">{e.date}</td><td>{e.journal_code}</td><td>{e.reference}</td>
                    <td>{e.description}{e.reversed_by_entry_id && <Pill tone="warn">reversed</Pill>}{e.reverses_entry_id && <Pill tone="info">reversal</Pill>}{e.source === 'conversion' && <Pill tone="info">opening</Pill>}</td>
                    <td className="num"><Money cents={e.total} /></td><td className="muted">{e.posted_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list.data && list.data.length >= 500 && <p className="muted small">Showing the newest 500. Narrow the dates to see more.</p>}
        </div>
        {q.id ? <EntryPanel id={Number(q.id)} onChanged={list.reload} /> : <aside className="card soft"><p className="muted">Pick an entry to see its lines.</p></aside>}
      </div>
    </div>
  );
}

function EntryPanel({ id, onChanged }: { id: number; onChanged: () => void }) {
  const { store, meta, toast } = useApp();
  const e = useLoad(() => api<EntryDetail>(`/stores/${store.id}/entries/${id}`), [store.id, id]);
  const [rev, setRev] = useState(false);
  const [revDate, setRevDate] = useState(meta.today);
  const [err, setErr] = useState<{ message: string; details?: unknown } | null>(null);

  if (e.error) return <aside className="card"><ErrorBox error={e.error} /></aside>;
  if (!e.data) return <aside className="card"><Loading /></aside>;
  const d = e.data;
  const reverse = async () => {
    try {
      const r = await api<EntryDetail>(`/stores/${store.id}/entries/${id}/reverse`, { body: { date: revDate } });
      toast(`Reversed by entry #${r.id}.`); setRev(false); onChanged(); go('entries', { id: r.id });
    } catch (x) { setErr(errMsg(x)); setRev(false); }
  };
  return (
    <aside className="card entry-panel">
      <div className="section-head">
        <h2>Entry #{d.id}</h2>
        {d.source !== 'conversion' && !d.reversed_by_entry_id && !d.reverses_entry_id && <button className="btn ghost" onClick={() => setRev(true)}>Reverse</button>}
      </div>
      <dl className="facts">
        <dt>Date</dt><dd>{d.date}</dd><dt>Journal</dt><dd>{d.journal_code}</dd><dt>Reference</dt><dd>{d.reference || '—'}</dd>
        <dt>Description</dt><dd>{d.description || '—'}</dd><dt>Posted</dt><dd>{d.posted_by} · {d.posted_at}</dd>
        {d.reversed_by_entry_id && <><dt>Reversed by</dt><dd><a href={href('entries', { id: d.reversed_by_entry_id })}>#{d.reversed_by_entry_id}</a></dd></>}
        {d.reverses_entry_id && <><dt>Reverses</dt><dd><a href={href('entries', { id: d.reverses_entry_id })}>#{d.reverses_entry_id}</a></dd></>}
      </dl>
      <ErrorBox error={err?.message} details={err?.details} />
      <div className="scroll-y">
        <table className="grid compact">
          <thead><tr><th>Account</th><th>Control</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
          <tbody>
            {d.lines.map((l) => (
              <tr key={l.id}>
                <td><a className="acct" href={href('gl', { account: l.account_number, from: d.date, to: d.date })}>{l.account_number}</a> <span className="small muted">{l.account_name}</span>{l.memo && <div className="small muted">{l.memo}</div>}</td>
                <td>{l.control}</td>
                <td className="num">{l.amount > 0 && <Money cents={l.amount} />}</td>
                <td className="num">{l.amount < 0 && <Money cents={-l.amount} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={2}>{d.lines.length} lines</td><td className="num"><Money cents={d.total} /></td><td className="num"><Money cents={d.total} /></td></tr></tfoot>
        </table>
      </div>
      {rev && (
        <Dialog title={`Reverse entry #${d.id}?`} onClose={() => setRev(false)} actions={<><button className="btn ghost" onClick={() => setRev(false)}>Cancel</button><button className="btn primary" onClick={reverse}>Post reversal</button></>}>
          <p>Clutch posts the exact opposite of every line and links the two entries. The original stays on record.</p>
          <label className="field"><span>Reversal date</span><input type="date" value={revDate} onChange={(ev) => setRevDate(ev.target.value)} /></label>
        </Dialog>
      )}
    </aside>
  );
}
