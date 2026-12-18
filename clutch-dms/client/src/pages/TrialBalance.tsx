import { api, qs } from '../api.ts';
import { go, href, type Route } from '../router.ts';
import { downloadCsv, dollars, ErrorBox, ExportButton, Loading, Money, PageHead, PrintButton, TYPE_LABEL, useApp, useLoad, yearStart } from '../ui.tsx';

interface Tb { rows: { id: number; number: string; name: string; type: string; department: string; balance: number }[]; debits: number; credits: number }

export function TrialBalance({ route }: { route: Route }) {
  const { store, meta } = useApp();
  const q = route.query;
  const asOf = q.asOf ?? meta.today;
  const zero = q.zero === '1';
  const tb = useLoad(() => api<Tb>(`/stores/${store.id}/reports/trial-balance${qs({ asOf, zero: zero ? '1' : undefined })}`), [store.id, asOf, zero]);
  const set = (patch: Record<string, string>) => go('tb', { ...q, ...patch });
  const d = tb.data;
  return (
    <div className="page">
      <PageHead title="Trial balance" sub={<>As of {asOf}. Click an account to see what's in it.</>} actions={<>
        {d && <ExportButton onClick={() => downloadCsv(`trial-balance-${asOf}.csv`, ['Account', 'Description', 'Type', 'Department', 'Debit', 'Credit'], d.rows.map((r) => [r.number, r.name, TYPE_LABEL[r.type], r.department, r.balance > 0 ? dollars(r.balance) : '', r.balance < 0 ? dollars(-r.balance) : '']))} />}
        <PrintButton />
      </>} />
      <div className="toolbar">
        <label className="field inline"><span>As of</span><input type="date" value={asOf} onChange={(e) => e.target.value && set({ asOf: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={zero} onChange={(e) => set({ zero: e.target.checked ? '1' : '' })} /> Show zero balances</label>
        <span className="grow" />
        {d && <span className={d.debits === d.credits ? 'ok-text' : 'warn-text'}>{d.debits === d.credits ? '✓ In balance' : 'Out of balance'}</span>}
      </div>
      <ErrorBox error={tb.error} />
      {!d ? <Loading /> : (
        <table className="grid tb">
          <thead><tr><th>Account</th><th>Description</th><th>Type</th><th>Dept</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.id}>
                <td><a className="acct" href={href('gl', { account: r.number, from: yearStart(asOf), to: asOf })}>{r.number}</a></td>
                <td>{r.name}</td><td className="muted">{TYPE_LABEL[r.type]}</td><td className="muted">{r.department}</td>
                <td className="num">{r.balance > 0 && <Money cents={r.balance} />}</td>
                <td className="num">{r.balance < 0 && <Money cents={-r.balance} />}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4}>{d.rows.length} accounts</td><td className="num"><Money cents={d.debits} /></td><td className="num"><Money cents={d.credits} /></td></tr></tfoot>
        </table>
      )}
    </div>
  );
}
