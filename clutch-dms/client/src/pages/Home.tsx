import { api } from '../api.ts';
import { href } from '../router.ts';
import { ErrorBox, Loading, Money, PageHead, Pill, StatusIcon, monthStart, useApp, useLoad } from '../ui.tsx';

interface Dash {
  asOf: string; inBalance: boolean; debits: number;
  monthToDate: { sales: number; gross: number; expenses: number; net: number };
  schedules: { number: string; name: string; balance: number; items: number; over60: number; unreconciled: number }[];
  counts: { entries: number; accounts: number; history: number; vendors: number; customers: number };
  recent: { id: number; date: string; journal_code: string; reference: string; description: string; posted_by: string; total: number }[];
}
interface SwitchRow { id: number; cutover_date: string; status: 'draft' | 'live'; source_system: string }

export function Home() {
  const { store, meta } = useApp();
  const dash = useLoad(() => api<Dash>(`/stores/${store.id}/dashboard`), [store.id]);
  const sw = useLoad(() => api<SwitchRow[]>(`/stores/${store.id}/switches`), [store.id]);
  const d = dash.data;
  const s = sw.data?.[0];
  const isNew = d && d.counts.accounts === 0;

  return (
    <div className="page">
      <PageHead title={store.name} sub={`Today is ${new Date(meta.today + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.`} />
      <ErrorBox error={dash.error || sw.error} />
      {!d ? <Loading /> : (
        <>
          {(isNew || (s && s.status === 'draft')) && (
            <section className="card hero">
              <div>
                <h2>{s ? 'Your switch is in progress.' : `Let's bring your books over from ${store.legacy_system}.`}</h2>
                <p>{s ? `Cutover ${s.cutover_date}. Pick up where you left off: files, columns, accounts, tie-out, go live.` : 'Export your files from the old system as they are. Clutch reads them, proves everything ties out to the penny, and only then goes live. You can roll back until live work starts.'}</p>
                <div className="row-actions">
                  <a className="btn primary" href={href('switch')}>{s ? 'Continue the switch' : 'Start the switch'}</a>
                  <a className="btn ghost" href={href('checklist')}>Cutover checklist</a>
                  <a className="btn ghost" href={href('learn')}>Old way → new way</a>
                </div>
              </div>
            </section>
          )}
          {!isNew && (
            <>
              <div className="tiles">
                <div className={`tile ${d.inBalance ? 'good' : 'bad'}`}><span>Books</span><strong>{d.inBalance ? 'In balance' : 'Out of balance'}</strong></div>
                <div className="tile"><span>Sales this month</span><Money cents={d.monthToDate.sales} /></div>
                <div className="tile"><span>Gross this month</span><Money cents={d.monthToDate.gross} /></div>
                <div className={`tile ${d.monthToDate.net < 0 ? 'bad' : ''}`}><span>Net this month</span><Money cents={d.monthToDate.net} /></div>
              </div>
              <div className="split even">
                <section className="card">
                  <div className="section-head"><h2>Schedules</h2><a href={href('schedules')}>All schedules</a></div>
                  <table className="grid compact clickable">
                    <tbody>
                      {d.schedules.filter((x) => x.balance || x.items).map((x) => (
                        <tr key={x.number} onClick={() => { location.hash = href('schedules', { account: x.number }); }}>
                          <td><span className="acct">{x.number}</span> {x.name}</td>
                          <td className="small">{x.unreconciled ? <Pill tone="warn">unreconciled</Pill> : x.over60 ? <span className="warn-text">{x.over60} over 60 days</span> : <span className="muted">{x.items} item{x.items === 1 ? '' : 's'}</span>}</td>
                          <td className="num"><Money cents={x.balance} drcr /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
                <section className="card">
                  <div className="section-head"><h2>Recent entries</h2><a href={href('entries', { from: monthStart(meta.today) })}>All entries</a></div>
                  <table className="grid compact clickable">
                    <tbody>
                      {d.recent.map((e) => (
                        <tr key={e.id} onClick={() => { location.hash = href('entries', { id: e.id }); }}>
                          <td>#{e.id}</td><td className="d">{e.date}</td><td>{e.journal_code} {e.description}</td><td className="muted small">{e.posted_by}</td><td className="num"><Money cents={e.total} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <a className="btn primary" href={href('je')}>New journal entry</a>
                </section>
              </div>
              {s && s.status === 'live' && (
                <section className="card soft live-note">
                  <StatusIcon tone="pass" />
                  <p>Live on Clutch since cutover {s.cutover_date}. {d.counts.history ? `${d.counts.history.toLocaleString()} lines of ${s.source_system} history are searchable in GL inquiry.` : ''} <a href={href('switch/parallel')}>Run a parallel month</a>.</p>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
