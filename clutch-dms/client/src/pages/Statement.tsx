import { api, qs } from '../api.ts';
import { go, href, type Route } from '../router.ts';
import { downloadCsv, dollars, ErrorBox, ExportButton, Loading, Money, PageHead, PrintButton, monthStart, useApp, useLoad } from '../ui.tsx';

interface Line { number: string; name: string; amount: number }
interface Block { department: string; sales: Line[]; cogs: Line[]; expenses: Line[]; totalSales: number; totalCogs: number; gross: number; totalExpenses: number; net: number }
interface Fs { from: string; to: string; blocks: Block[]; totals: { sales: number; gross: number; expenses: number; net: number }; balanceSheet: { assets: number; liabilities: number; equity: number; earnings: number } }

export function Statement({ route }: { route: Route }) {
  const { store, meta } = useApp();
  const q = route.query;
  const from = q.from ?? monthStart(meta.today);
  const to = q.to ?? meta.today;
  const fs = useLoad(() => api<Fs>(`/stores/${store.id}/reports/financial-statement${qs({ from, to })}`), [store.id, from, to]);
  const set = (patch: Record<string, string>) => go('fs', { ...q, ...patch });
  const d = fs.data;
  const gl = (n: string) => href('gl', { account: n, from, to });

  const exportCsv = () => {
    if (!d) return;
    const rows: (string | number)[][] = [];
    for (const b of d.blocks) {
      for (const l of b.sales) rows.push([b.department, 'Sales', l.number, l.name, dollars(l.amount)]);
      for (const l of b.cogs) rows.push([b.department, 'Cost of sales', l.number, l.name, dollars(l.amount)]);
      rows.push([b.department, 'Gross profit', '', '', dollars(b.gross)]);
      for (const l of b.expenses) rows.push([b.department, 'Expenses', l.number, l.name, dollars(l.amount)]);
      rows.push([b.department, 'Department net', '', '', dollars(b.net)]);
    }
    downloadCsv(`financial-statement-${from}-to-${to}.csv`, ['Department', 'Section', 'Account', 'Description', 'Amount'], rows);
  };

  return (
    <div className="page">
      <PageHead title="Financial statement" sub="By department: sales, cost of sales, gross, expenses, net." actions={<><ExportButton onClick={exportCsv} /><PrintButton /></>} />
      <div className="toolbar">
        <label className="field inline"><span>From</span><input type="date" value={from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
        <label className="field inline"><span>To</span><input type="date" value={to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
        <a className="btn ghost" href={href('fs', { from: monthStart(meta.today), to: meta.today })}>Month to date</a>
        <a className="btn ghost" href={href('fs', { from: `${meta.today.slice(0, 4)}-01-01`, to: meta.today })}>Year to date</a>
      </div>
      <ErrorBox error={fs.error} />
      {!d ? <Loading /> : (
        <>
          <div className="tiles">
            <div className="tile"><span>Total sales</span><Money cents={d.totals.sales} /></div>
            <div className="tile"><span>Gross profit</span><Money cents={d.totals.gross} /></div>
            <div className="tile"><span>Expenses</span><Money cents={d.totals.expenses} /></div>
            <div className={`tile ${d.totals.net < 0 ? 'bad' : 'good'}`}><span>Net</span><Money cents={d.totals.net} /></div>
          </div>
          <div className="dept-grid">
            {d.blocks.map((b) => (
              <section key={b.department} className="card dept">
                <h3>{b.department}</h3>
                <table className="grid compact">
                  <tbody>
                    {b.sales.map((l) => <tr key={l.number}><td><a className="acct" href={gl(l.number)}>{l.number}</a> {l.name}</td><td className="num"><Money cents={l.amount} /></td></tr>)}
                    {b.sales.length > 0 && <tr className="sum"><td>Sales</td><td className="num"><Money cents={b.totalSales} /></td></tr>}
                    {b.cogs.map((l) => <tr key={l.number}><td><a className="acct" href={gl(l.number)}>{l.number}</a> {l.name}</td><td className="num"><Money cents={l.amount} /></td></tr>)}
                    {(b.sales.length > 0 || b.cogs.length > 0) && <tr className="sum strong"><td>Gross profit</td><td className="num"><Money cents={b.gross} /></td></tr>}
                    {b.expenses.map((l) => <tr key={l.number}><td><a className="acct" href={gl(l.number)}>{l.number}</a> {l.name}</td><td className="num"><Money cents={l.amount} /></td></tr>)}
                    <tr className="sum strong"><td>Department net</td><td className="num"><Money cents={b.net} /></td></tr>
                  </tbody>
                </table>
              </section>
            ))}
            {!d.blocks.length && <p className="muted">No income or expense activity in these dates.</p>}
          </div>
          <section className="card">
            <h3>Balance sheet as of {to}</h3>
            <table className="grid compact bs">
              <tbody>
                <tr><td>Total assets</td><td className="num"><Money cents={d.balanceSheet.assets} /></td></tr>
                <tr><td>Total liabilities</td><td className="num"><Money cents={d.balanceSheet.liabilities} /></td></tr>
                <tr><td>Equity</td><td className="num"><Money cents={d.balanceSheet.equity} /></td></tr>
                <tr><td>Current earnings (not yet closed to equity)</td><td className="num"><Money cents={d.balanceSheet.earnings} /></td></tr>
                <tr className="sum strong"><td>Liabilities + equity + earnings</td><td className="num"><Money cents={d.balanceSheet.liabilities + d.balanceSheet.equity + d.balanceSheet.earnings} /></td></tr>
              </tbody>
            </table>
            <p className="muted small">Opening balances from the switch are left out of the department figures above so a month started mid-year shows only Clutch activity.</p>
          </section>
        </>
      )}
    </div>
  );
}
