import { api, qs } from '../api.ts';
import { go, href, type Route } from '../router.ts';
import { downloadCsv, dollars, Empty, ErrorBox, ExportButton, Loading, Money, PageHead, Pill, PrintButton, useApp, useLoad } from '../ui.tsx';

interface SchedSummary { number: string; name: string; department: string; balance: number; items: number; over60: number; unreconciled: number }
interface Sched {
  account: { number: string; name: string }; asOf: string; total: number; gl: number; outOfBalance: number;
  buckets: { current: number; d31: number; d61: number; d91: number };
  items: { control: string; balance: number; oldest: string; latest: string; days: number; lines: number; memo: string }[];
}

export function Schedules({ route }: { route: Route }) {
  const { store, meta } = useApp();
  const q = route.query;
  const asOf = q.asOf ?? meta.today;
  const account = q.account;
  const list = useLoad(() => api<SchedSummary[]>(`/stores/${store.id}/reports/schedules${qs({ asOf })}`), [store.id, asOf]);
  const detail = useLoad(() => (account ? api<Sched>(`/stores/${store.id}/reports/schedules/${encodeURIComponent(account)}${qs({ asOf })}`) : Promise.resolve(undefined)), [store.id, account, asOf]);
  const set = (patch: Record<string, string | undefined>) => go('schedules', { ...q, ...patch });
  const s = detail.data;

  return (
    <div className="page">
      <PageHead title="Schedules" sub="Every scheduled account, by control number, with aging. The tie to the GL is checked for you."
        actions={<label className="field inline"><span>As of</span><input type="date" value={asOf} onChange={(e) => e.target.value && set({ asOf: e.target.value })} /></label>} />
      <ErrorBox error={list.error || detail.error} />
      <div className="split sched">
        <nav className="sched-list" aria-label="Scheduled accounts">
          {!list.data ? <Loading /> : !list.data.length ? <Empty title="No scheduled accounts.">Mark an account as scheduled in the chart of accounts.</Empty> : list.data.map((x) => (
            <a key={x.number} href={href('schedules', { ...q, account: x.number })} className={account === x.number ? 'active' : ''}>
              <span><strong className="acct">{x.number}</strong> {x.name}</span>
              <span className="sched-meta">
                <Money cents={x.balance} drcr />
                <span className="small muted">{x.items} item{x.items === 1 ? '' : 's'}{x.over60 ? <> · <span className="warn-text">{x.over60} over 60 days</span></> : null}</span>
                {x.unreconciled !== 0 && <Pill tone="warn">unreconciled <Money cents={x.unreconciled} /></Pill>}
              </span>
            </a>
          ))}
        </nav>
        <div>
          {!account ? <Empty title="Pick a schedule." /> : !s ? <Loading /> : (
            <>
              <div className="acct-head">
                <h2><span className="acct">{s.account.number}</span> {s.account.name}</h2>
                <div>
                  <ExportButton onClick={() => downloadCsv(`schedule-${s.account.number}-${asOf}.csv`, ['Control', 'Description', 'Open since', 'Days', 'Last activity', 'Balance'], s.items.map((i) => [i.control, i.memo, i.oldest, i.days, i.latest, dollars(i.balance)]))} />
                  <PrintButton />
                </div>
              </div>
              <div className="tiles">
                <div className="tile"><span>GL balance</span><Money cents={s.gl} drcr /></div>
                <div className="tile"><span>Schedule total</span><Money cents={s.total} drcr /></div>
                <div className={`tile ${s.outOfBalance ? 'bad' : 'good'}`}><span>Schedule vs GL</span>{s.outOfBalance ? <Money cents={s.outOfBalance} /> : <strong>Ties</strong>}</div>
                <div className="tile"><span>0–30 days</span><Money cents={s.buckets.current} drcr /></div>
                <div className="tile"><span>31–60</span><Money cents={s.buckets.d31} drcr /></div>
                <div className="tile"><span>61–90</span><Money cents={s.buckets.d61} drcr /></div>
                <div className={`tile ${s.buckets.d91 ? 'bad' : ''}`}><span>Over 90</span><Money cents={s.buckets.d91} drcr /></div>
              </div>
              <table className="grid">
                <thead><tr><th>Control #</th><th>Description</th><th>Open since</th><th className="num">Days</th><th>Last activity</th><th className="num">Balance</th></tr></thead>
                <tbody>
                  {s.items.map((i) => (
                    <tr key={i.control} className={i.control === 'UNRECONCILED' ? 'row-warn' : i.days > 60 ? 'row-old' : ''}>
                      <td><a href={href('gl', { account: s.account.number, control: i.control, from: '2000-01-01', to: asOf })}>{i.control || '(blank)'}</a></td>
                      <td>{i.control === 'UNRECONCILED' ? 'Difference between schedule and GL at cutover. Work it to zero.' : i.memo}</td>
                      <td className="d">{i.oldest}</td>
                      <td className="num">{i.days}</td>
                      <td className="d">{i.latest}</td>
                      <td className="num"><Money cents={i.balance} drcr /></td>
                    </tr>
                  ))}
                  {!s.items.length && <tr><td colSpan={6} className="muted">Nothing open.</td></tr>}
                </tbody>
                <tfoot><tr><td colSpan={5}>{s.items.length} open item{s.items.length === 1 ? '' : 's'}</td><td className="num"><Money cents={s.total} drcr /></td></tr></tfoot>
              </table>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
