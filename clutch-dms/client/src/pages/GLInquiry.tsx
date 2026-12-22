import { useState } from 'react';
import { api, qs } from '../api.ts';
import { go, href, type Route } from '../router.ts';
import { downloadCsv, dollars, Empty, ErrorBox, ExportButton, Loading, Money, PageHead, PrintButton, yearStart, useApp, useLoad, Pill } from '../ui.tsx';

interface Gl {
  account: { number: string; name: string; type: string; scheduled: number }; from: string; to: string; control: string; beginning: number; ending: number;
  lines: { entry_id: number; date: string; journal: string; reference: string; description: string; control: string; memo: string; amount: number; balance: number; source: string }[];
  history: { date: string; journal: string; reference: string; control: string; description: string; amount: number; legacy_account: string }[];
  historyTotal: number;
}

export function GLInquiry({ route }: { route: Route }) {
  const { store, meta, toast } = useApp();
  const q = route.query;
  const account = q.account ?? '';
  const from = q.from ?? yearStart(meta.today);
  const to = q.to ?? meta.today;
  const [acctInput, setAcctInput] = useState(account);
  const [ctlInput, setCtlInput] = useState(q.control ?? '');
  const accounts = useLoad(() => api<{ number: string; name: string }[]>(`/stores/${store.id}/accounts`), [store.id]);
  const gl = useLoad(() => (account ? api<Gl>(`/stores/${store.id}/reports/gl${qs({ account, from, to, control: q.control })}`) : Promise.resolve(undefined)), [store.id, account, from, to, q.control]);
  const set = (patch: Record<string, string>) => go('gl', { ...q, ...patch });
  const d = gl.data;
  const exportHistory = async () => {
    try {
      const full = await api<Gl>(`/stores/${store.id}/reports/gl${qs({ account, from, to, control: q.control, allHistory: 1 })}`);
      downloadCsv(`history-${full.account.number}.csv`, ['Date', 'Old account', 'Journal', 'Reference', 'Control', 'Description', 'Debit', 'Credit'],
        full.history.map((h) => [h.date, h.legacy_account, h.journal, h.reference, h.control, h.description, h.amount > 0 ? dollars(h.amount) : '', h.amount < 0 ? dollars(-h.amount) : '']));
    } catch (e) { toast(e instanceof Error ? e.message : 'The export did not finish.'); }
  };
  const [showHistory, setShowHistory] = useState(true);

  return (
    <div className="page">
      <PageHead title="GL inquiry" sub="Beginning balance, every line with a running balance, and your old system's history underneath."
        actions={d && <>
          <ExportButton onClick={() => downloadCsv(`gl-${d.account.number}-${from}-to-${to}.csv`, ['Date', 'Entry', 'Journal', 'Reference', 'Control', 'Description', 'Debit', 'Credit', 'Balance'],
            [['', '', '', '', '', 'Beginning balance', '', '', dollars(d.beginning)], ...d.lines.map((l) => [l.date, l.entry_id, l.journal, l.reference, l.control, l.memo || l.description, l.amount > 0 ? dollars(l.amount) : '', l.amount < 0 ? dollars(-l.amount) : '', dollars(l.balance)])])} />
          <PrintButton />
        </>} />
      <datalist id="gl-accts">{accounts.data?.map((a) => <option key={a.number} value={a.number}>{a.name}</option>)}</datalist>
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); set({ account: acctInput.trim(), control: ctlInput.trim() }); }}>
        <label className="field inline"><span>Account</span><input list="gl-accts" value={acctInput} onChange={(e) => setAcctInput(e.target.value)} className="acct-input" autoFocus={!account} placeholder="e.g. 205" /></label>
        <label className="field inline"><span>Control #</span><input value={ctlInput} onChange={(e) => setCtlInput(e.target.value.toUpperCase())} placeholder="optional" style={{ width: 110 }} /></label>
        <label className="field inline"><span>From</span><input type="date" value={from} onChange={(e) => e.target.value && set({ from: e.target.value })} /></label>
        <label className="field inline"><span>To</span><input type="date" value={to} onChange={(e) => e.target.value && set({ to: e.target.value })} /></label>
        <button className="btn primary" type="submit">Look up</button>
      </form>
      <ErrorBox error={gl.error} />
      {!account ? <Empty title="Type an account number.">Tip: press <kbd>Ctrl</kbd>+<kbd>K</kbd> anywhere and type the number to jump straight here.</Empty>
        : !d ? (gl.loading ? <Loading /> : null) : (
          <>
            <div className="acct-head">
              <h2><span className="acct">{d.account.number}</span> {d.account.name}{d.control && <> · control {d.control}</>}</h2>
              {d.account.scheduled ? <a className="btn ghost" href={href('schedules', { account: d.account.number, asOf: to })}>Open schedule</a> : null}
            </div>
            <table className="grid">
              <thead><tr><th>Date</th><th>Entry</th><th>Jrnl</th><th>Reference</th><th>Control</th><th>Description</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr></thead>
              <tbody>
                <tr className="subtle"><td className="d">{from}</td><td colSpan={7}>Beginning balance</td><td className="num"><Money cents={d.beginning} drcr /></td></tr>
                {d.lines.map((l, i) => (
                  <tr key={i}>
                    <td className="d">{l.date}</td>
                    <td><a href={href('entries', { id: l.entry_id })}>{l.entry_id}</a></td>
                    <td>{l.journal}</td><td>{l.reference}</td>
                    <td>{l.control && <a href={href('gl', { account: d.account.number, control: l.control, from, to })}>{l.control}</a>}</td>
                    <td>{l.memo || l.description}{l.source === 'conversion' && <Pill tone="info">opening</Pill>}</td>
                    <td className="num">{l.amount > 0 && <Money cents={l.amount} />}</td>
                    <td className="num">{l.amount < 0 && <Money cents={-l.amount} />}</td>
                    <td className="num"><Money cents={l.balance} drcr /></td>
                  </tr>
                ))}
                {!d.lines.length && <tr><td colSpan={9} className="muted">No activity in Clutch for these dates.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={8}>Ending balance {to}</td><td className="num"><Money cents={d.ending} drcr /></td></tr></tfoot>
            </table>

            {d.history.length > 0 && (
              <section className="history">
                <div className="section-head">
                  <h3>From the old system <span className="muted small">{d.historyTotal.toLocaleString()} lines before the switch{d.historyTotal > d.history.length && ` · showing the latest ${d.history.length.toLocaleString()}; narrow the dates or control # to see others, or export for all`}</span></h3>
                  <div>
                    <button className="btn ghost" onClick={() => setShowHistory((x) => !x)}>{showHistory ? 'Hide' : 'Show'}</button>
                    <ExportButton onClick={exportHistory} />
                  </div>
                </div>
                {showHistory && (
                  <table className="grid history-grid">
                    <thead><tr><th>Date</th><th>Old acct</th><th>Jrnl</th><th>Reference</th><th>Control</th><th>Description</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
                    <tbody>
                      {d.history.map((h, i) => (
                        <tr key={i}>
                          <td className="d">{h.date}</td><td>{h.legacy_account}</td><td>{h.journal}</td><td>{h.reference}</td><td>{h.control}</td><td>{h.description}</td>
                          <td className="num">{h.amount > 0 && <Money cents={h.amount} />}</td>
                          <td className="num">{h.amount < 0 && <Money cents={-h.amount} />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            )}
          </>
        )}
    </div>
  );
}
