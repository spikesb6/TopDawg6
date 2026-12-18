import { useState } from 'react';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { Dialog, ErrorBox, errMsg, Loading, Money, PageHead, Pill, useApp, useLoad } from '../ui.tsx';

interface Period { period: string; status: 'open' | 'closed'; closed_at: string | null; closed_by: string | null; entries: number; activity: number }

const monthName = (p: string) => new Date(`${p}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const lastDay = (p: string) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

export function Periods() {
  const { store, meta, toast } = useApp();
  const list = useLoad(() => api<Period[]>(`/stores/${store.id}/periods`), [store.id]);
  const [confirm, setConfirm] = useState<{ p: Period; action: 'close' | 'reopen' } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const current = meta.today.slice(0, 7);
  const periods = list.data ? (list.data.some((p) => p.period === current) ? list.data : [{ period: current, status: 'open' as const, closed_at: null, closed_by: null, entries: 0, activity: 0 }, ...list.data]) : undefined;

  const act = async () => {
    if (!confirm) return;
    try {
      list.setData(await api<Period[]>(`/stores/${store.id}/periods/${confirm.p.period}/${confirm.action}`, { method: 'POST' }));
      toast(`${monthName(confirm.p.period)} ${confirm.action === 'close' ? 'closed' : 'reopened'}.`);
    } catch (e) { setErr(errMsg(e).message); }
    setConfirm(null);
  };

  return (
    <div className="page narrow">
      <PageHead title="Month end" sub="Close a month when the statement is final. Nobody can post into a closed month." />
      <ErrorBox error={list.error || err} />
      {!periods ? <Loading /> : (
        <table className="grid">
          <thead><tr><th>Month</th><th>Status</th><th className="num">Entries</th><th className="num">Activity</th><th /></tr></thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p.period}>
                <td><strong>{monthName(p.period)}</strong><div className="small muted"><a href={href('tb', { asOf: lastDay(p.period) })}>Trial balance</a> · <a href={href('fs', { from: `${p.period}-01`, to: lastDay(p.period) })}>Statement</a></div></td>
                <td>{p.status === 'closed' ? <><Pill tone="pass">Closed</Pill><div className="small muted">{p.closed_by} · {p.closed_at?.slice(0, 10)}</div></> : <Pill tone="info">Open</Pill>}</td>
                <td className="num">{p.entries.toLocaleString()}</td>
                <td className="num"><Money cents={p.activity} /></td>
                <td>{p.status === 'closed'
                  ? <button className="btn ghost" onClick={() => setConfirm({ p, action: 'reopen' })}>Reopen</button>
                  : <button className="btn primary" onClick={() => setConfirm({ p, action: 'close' })}>Close month</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {confirm && (
        <Dialog title={`${confirm.action === 'close' ? 'Close' : 'Reopen'} ${monthName(confirm.p.period)}?`} onClose={() => setConfirm(null)}
          actions={<><button className="btn ghost" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" onClick={act}>{confirm.action === 'close' ? 'Close month' : 'Reopen month'}</button></>}>
          <p>{confirm.action === 'close' ? 'Entries dated in this month will be refused until it is reopened.' : 'Entries can be posted into this month again. This is recorded with your name.'}</p>
        </Dialog>
      )}
    </div>
  );
}
