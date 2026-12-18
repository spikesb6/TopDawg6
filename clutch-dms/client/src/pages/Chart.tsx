import { useState } from 'react';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { Dialog, downloadCsv, dollars, ErrorBox, errMsg, ExportButton, Loading, Money, PageHead, Pill, TYPE_LABEL, useApp, useLoad } from '../ui.tsx';

interface Account { id: number; number: string; name: string; type: string; department: string; scheduled: number; active: number; balance: number }

export function Chart() {
  const { store, meta, toast } = useApp();
  const list = useLoad(() => api<Account[]>(`/stores/${store.id}/accounts`), [store.id]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const [err, setErr] = useState<{ message: string; details?: unknown } | null>(null);

  const rows = (list.data ?? []).filter((a) => !q || `${a.number} ${a.name} ${a.department}`.toLowerCase().includes(q.toLowerCase()));
  const save = async () => {
    if (!editing) return;
    setErr(null);
    const body = { number: editing.number, name: editing.name, type: editing.type, department: editing.department, scheduled: !!editing.scheduled, active: editing.active !== 0 };
    try {
      if (editing.id) await api(`/stores/${store.id}/accounts/${editing.id}`, { method: 'PATCH', body });
      else await api(`/stores/${store.id}/accounts`, { body });
      toast(`Account ${editing.number} saved.`); setEditing(null); list.reload();
    } catch (e) { setErr(errMsg(e)); }
  };

  return (
    <div className="page">
      <PageHead title="Chart of accounts" sub="Your account numbers, as they were. Scheduled accounts require a control number on every line."
        actions={<>
          {list.data && <ExportButton onClick={() => downloadCsv('chart-of-accounts.csv', ['Account', 'Description', 'Type', 'Department', 'Scheduled', 'Active', 'Balance'], list.data!.map((a) => [a.number, a.name, TYPE_LABEL[a.type], a.department, a.scheduled ? 'Y' : 'N', a.active ? 'Y' : 'N', dollars(a.balance)]))} />}
          <button className="btn primary" onClick={() => { setErr(null); setEditing({ type: 'expense', department: '', scheduled: 0, active: 1 }); }}>New account</button>
        </>} />
      <div className="toolbar"><input className="search" placeholder="Find an account" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an account" /></div>
      <ErrorBox error={list.error} />
      {!list.data ? <Loading /> : (
        <table className="grid">
          <thead><tr><th>Account</th><th>Description</th><th>Type</th><th>Department</th><th>Schedule</th><th className="num">Balance</th><th /></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={a.active ? '' : 'inactive'}>
                <td><a className="acct" href={href('gl', { account: a.number })}>{a.number}</a></td>
                <td>{a.name}{!a.active && <Pill tone="skip">inactive</Pill>}</td>
                <td>{TYPE_LABEL[a.type]}</td><td>{a.department}</td>
                <td>{a.scheduled ? <a href={href('schedules', { account: a.number })}>Scheduled</a> : ''}</td>
                <td className="num"><Money cents={a.balance} drcr blankZero /></td>
                <td><button className="btn link" onClick={() => { setErr(null); setEditing(a); }}>Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && (
        <Dialog title={editing.id ? `Edit account ${editing.number}` : 'New account'} onClose={() => setEditing(null)} actions={<><button className="btn ghost" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
          <ErrorBox error={err?.message} />
          <div className="row-fields">
            <label className="field"><span>Number</span><input value={editing.number ?? ''} disabled={!!editing.id} onChange={(e) => setEditing({ ...editing, number: e.target.value.trim() })} className="acct-input" /></label>
            <label className="field grow"><span>Description</span><input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
          </div>
          <div className="row-fields">
            <label className="field"><span>Type</span><select value={editing.type} onChange={(e) => setEditing({ ...editing, type: e.target.value })}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field"><span>Department</span><select value={editing.department ?? ''} onChange={(e) => setEditing({ ...editing, department: e.target.value })}><option value="">—</option>{meta.departments.map((d) => <option key={d}>{d}</option>)}</select></label>
          </div>
          <label className="check"><input type="checkbox" checked={!!editing.scheduled} onChange={(e) => setEditing({ ...editing, scheduled: e.target.checked ? 1 : 0 })} /> Scheduled (every line needs a control number)</label>
          <label className="check"><input type="checkbox" checked={editing.active !== 0} onChange={(e) => setEditing({ ...editing, active: e.target.checked ? 1 : 0 })} /> Active</label>
          {editing.id && <p className="muted small">Account numbers can't change once created, so history always lines up.</p>}
        </Dialog>
      )}
    </div>
  );
}
