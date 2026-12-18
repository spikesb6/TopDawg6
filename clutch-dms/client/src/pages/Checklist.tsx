import { api } from '../api.ts';
import { ErrorBox, errMsg, Loading, PageHead, useApp, useLoad } from '../ui.tsx';

interface Item { id: number; department: string; title: string; detail: string; offset_days: number; owner: string; status: 'todo' | 'doing' | 'done' }
interface SwitchRow { cutover_date: string }

const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const when = (n: number) => (n === 0 ? 'Cutover day' : n < 0 ? `${-n} days before` : `${n} days after`);

export function Checklist() {
  const { store, meta, toast } = useApp();
  const items = useLoad(() => api<Item[]>(`/stores/${store.id}/checklist`), [store.id]);
  const sw = useLoad(() => api<SwitchRow[]>(`/stores/${store.id}/switches`), [store.id]);
  const cutover = sw.data?.[0]?.cutover_date;
  const update = async (it: Item, patch: Partial<Item>) => {
    try {
      const r = await api<Item>(`/stores/${store.id}/checklist/${it.id}`, { method: 'PATCH', body: patch });
      items.setData(items.data!.map((x) => (x.id === r.id ? r : x)));
    } catch (e) { toast(errMsg(e).message, 'err'); }
  };
  const done = items.data?.filter((i) => i.status === 'done').length ?? 0;
  const total = items.data?.length ?? 0;
  return (
    <div className="page">
      <PageHead title="Cutover checklist" sub={cutover ? `Dates are counted from your cutover date, ${cutover}.` : 'Set a cutover date in the Switch Center to see real dates.'} />
      <ErrorBox error={items.error} />
      {!items.data ? <Loading /> : (
        <>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Checklist progress">
            <div style={{ width: `${total ? (done / total) * 100 : 0}%` }} /><span>{done} of {total} done</span>
          </div>
          <table className="grid checklist-grid">
            <thead><tr><th>When</th><th>Department</th><th>Task</th><th>Owner</th><th>Status</th></tr></thead>
            <tbody>
              {items.data.map((it) => {
                const due = cutover ? addDays(cutover, it.offset_days) : null;
                const late = due && it.status !== 'done' && due < meta.today;
                return (
                  <tr key={it.id} className={it.status === 'done' ? 'done' : ''}>
                    <td><strong>{due ?? when(it.offset_days)}</strong>{due && <div className="small muted">{when(it.offset_days)}</div>}{late && <div className="small warn-text">past due</div>}</td>
                    <td>{it.department}</td>
                    <td><strong>{it.title}</strong><div className="small muted">{it.detail}</div></td>
                    <td><input defaultValue={it.owner} placeholder="Who?" onBlur={(e) => e.target.value !== it.owner && update(it, { owner: e.target.value })} aria-label={`Owner of ${it.title}`} style={{ width: 120 }} /></td>
                    <td>
                      <select value={it.status} onChange={(e) => update(it, { status: e.target.value as Item['status'] })} aria-label={`Status of ${it.title}`} className={`status-${it.status}`}>
                        <option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
