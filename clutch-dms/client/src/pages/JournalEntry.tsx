import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { formatCents, parseAmount } from '../../../shared/money.ts';
import { ErrorBox, errMsg, Money, PageHead, useApp, useLoad } from '../ui.tsx';

interface Account { id: number; number: string; name: string; type: string; scheduled: number; active: number }
interface Journal { code: string; name: string }
interface Line { account: string; control: string; memo: string; debit: string; credit: string }

const blank = (): Line => ({ account: '', control: '', memo: '', debit: '', credit: '' });
const COLS = ['account', 'control', 'memo', 'debit', 'credit'] as const;

/** An unposted entry kept in the browser. Anything damaged or from an older version is ignored, never shown half-read. */
function readDraft(key: string): { journal: string; date: string; reference: string; description: string; lines: Line[] } | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) || 'null');
    const text = (v: unknown) => typeof v === 'string';
    if (!d || ![d.journal, d.date, d.reference, d.description].every(text) || !Array.isArray(d.lines) || d.lines.length < 2) return null;
    return d.lines.every((l: Line | null) => l && COLS.every((c) => text(l[c]))) ? d : null;
  } catch { return null; }
}

export function JournalEntry() {
  const { store, meta, toast } = useApp();
  const accounts = useLoad(() => api<Account[]>(`/stores/${store.id}/accounts`), [store.id]);
  const journals = useLoad(() => api<Journal[]>(`/stores/${store.id}/journals`), [store.id]);
  const draftKey = `clutch.je.${store.id}`;
  const saved = useMemo(() => readDraft(draftKey), [draftKey]);
  const [journal, setJournal] = useState<string>(saved?.journal ?? 'GJ');
  const [date, setDate] = useState<string>(saved?.date ?? meta.today);
  const [reference, setReference] = useState<string>(saved?.reference ?? '');
  const [description, setDescription] = useState<string>(saved?.description ?? '');
  const [lines, setLines] = useState<Line[]>(saved?.lines ?? [blank(), blank()]);
  const [err, setErr] = useState<{ message: string; details?: unknown } | null>(null);
  const [posting, setPosting] = useState(false);
  const busy = useRef(false);
  const [last, setLast] = useState<{ id: number; total: number } | null>(null);
  const grid = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    localStorage.setItem(draftKey, JSON.stringify({ journal, date, reference, description, lines }));
  }, [draftKey, journal, date, reference, description, lines]);

  const byNumber = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.number, a])), [accounts.data]);
  const amount = (l: Line) => {
    const d = parseAmount(l.debit); const c = parseAmount(l.credit);
    return (typeof d === 'number' ? d : 0) - (typeof c === 'number' ? Math.abs(c) : 0);
  };
  const used = lines.filter((l) => l.account || l.debit || l.credit);
  const debits = used.reduce((s, l) => s + Math.max(0, amount(l)), 0);
  const credits = used.reduce((s, l) => s + Math.max(0, -amount(l)), 0);
  const diff = debits - credits;

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  // Focus moves synchronously so keystrokes typed ahead land in the right cell.
  const focusCell = (row: number, col: number) => {
    grid.current?.querySelector<HTMLInputElement>(`[data-cell="${row}-${col}"]`)?.focus();
  };
  const addRowAndFocus = (row: number) => {
    flushSync(() => setLines((ls) => [...ls, blank()]));
    focusCell(row, 0);
  };

  const lineProblems = (l: Line): string | null => {
    if (!l.account && !l.debit && !l.credit) return null;
    const a = byNumber.get(l.account.trim());
    if (!a) return l.account ? `No account ${l.account}` : 'Pick an account';
    if (!a.active) return 'Account is inactive';
    if (a.scheduled && !l.control.trim()) return 'Scheduled account: needs a control #';
    if (parseAmount(l.debit) === undefined || parseAmount(l.credit) === undefined) return 'Amount not readable';
    if (amount(l) === 0) return 'Enter a debit or credit';
    return null;
  };

  const post = async () => {
    // State updates arrive too late to stop a second Ctrl+Enter, so a ref guards against posting twice.
    if (busy.current) return;
    if (!canPost) { setErr({ message: diff ? 'Not posted: the entry is out of balance.' : 'Not posted: finish at least two lines first.' }); return; }
    busy.current = true;
    setErr(null);
    const body = {
      journal, date, reference, description,
      lines: used.map((l) => ({ account: l.account.trim(), control: l.control.trim(), memo: l.memo.trim(), amount: amount(l) })),
    };
    setPosting(true);
    try {
      const e = await api<{ id: number; total: number }>(`/stores/${store.id}/entries`, { body });
      setLast(e);
      toast(`Entry #${e.id} posted.`);
      flushSync(() => { setLines([blank(), blank()]); setReference(''); setDescription(''); });
      focusCell(0, 0);
    } catch (e) { setErr(errMsg(e)); }
    busy.current = false;
    setPosting(false);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); post(); return; }
    const field = COLS[col];
    if (e.key === '=' && (field === 'debit' || field === 'credit')) {
      e.preventDefault();
      const others = lines.reduce((s, l, k) => (k === row ? s : s + amount(l)), 0);
      const need = -others;
      setLine(row, need >= 0 ? { debit: need ? formatCents(need) : '', credit: '' } : { debit: '', credit: formatCents(-need) });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // Skip the control column on unscheduled accounts, and credit when a debit was entered.
      let next = col + 1;
      if (next === 1 && !byNumber.get(lines[row].account.trim())?.scheduled) next = 2;
      if (field === 'debit' && lines[row].debit.trim()) next = 5;
      if (next >= COLS.length) {
        if (row === lines.length - 1) addRowAndFocus(row + 1);
        else focusCell(row + 1, 0);
      } else focusCell(row, next);
    }
    if (e.key === 'ArrowDown' && row < lines.length - 1) { e.preventDefault(); focusCell(row + 1, col); }
    if (e.key === 'ArrowUp' && row > 0) { e.preventDefault(); focusCell(row - 1, col); }
  };

  const problems = used.map(lineProblems);
  const canPost = used.length >= 2 && diff === 0 && problems.every((p) => !p) && !posting;

  return (
    <div className="page">
      <PageHead title="Journal entry" sub="Same journals, account numbers and control numbers you already use."
        actions={last && <a className="btn ghost" href={href('entries', { id: last.id })}>Last posted: #{last.id}</a>} />
      <datalist id="acct-list">{(accounts.data ?? []).filter((a) => a.active).map((a) => <option key={a.id} value={a.number}>{a.name}</option>)}</datalist>
      <section className="card je">
        <div className="row-fields">
          <label className="field"><span>Journal</span>
            <select value={journal} onChange={(e) => setJournal(e.target.value)}>
              {(journals.data ?? [{ code: journal, name: '' }]).map((j) => <option key={j.code} value={j.code}>{j.code} {j.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Date</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field"><span>Reference</span><input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ref #" maxLength={30} /></label>
          <label className="field grow"><span>Description</span><input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this entry for?" /></label>
        </div>
        <table className="grid je-grid">
          <thead><tr><th style={{ width: '22%' }}>Account</th><th style={{ width: '14%' }}>Control #</th><th>Memo</th><th className="num" style={{ width: '13%' }}>Debit</th><th className="num" style={{ width: '13%' }}>Credit</th><th style={{ width: 32 }} /></tr></thead>
          <tbody ref={grid}>
            {lines.map((l, i) => {
              const a = byNumber.get(l.account.trim());
              const prob = lineProblems(l);
              return (
                <tr key={i} className={prob && (l.debit || l.credit) ? 'row-warn' : ''}>
                  <td>
                    <input data-cell={`${i}-0`} list="acct-list" value={l.account} onChange={(e) => setLine(i, { account: e.target.value })} onKeyDown={(e) => onKey(e, i, 0)} className="acct-input" aria-label={`Line ${i + 1} account`} autoFocus={i === 0} />
                    <div className={`small ${a ? 'muted' : 'warn-text'}`}>{a ? a.name : l.account ? 'No such account' : '\u00a0'}</div>
                  </td>
                  <td>
                    <input data-cell={`${i}-1`} value={l.control} onChange={(e) => setLine(i, { control: e.target.value.toUpperCase() })} onKeyDown={(e) => onKey(e, i, 1)} className={a?.scheduled && !l.control ? 'invalid' : ''} placeholder={a?.scheduled ? 'required' : ''} aria-label={`Line ${i + 1} control number`} />
                  </td>
                  <td><input data-cell={`${i}-2`} value={l.memo} onChange={(e) => setLine(i, { memo: e.target.value })} onKeyDown={(e) => onKey(e, i, 2)} aria-label={`Line ${i + 1} memo`} /></td>
                  <td><input data-cell={`${i}-3`} className="num" inputMode="decimal" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} onKeyDown={(e) => onKey(e, i, 3)} aria-label={`Line ${i + 1} debit`} /></td>
                  <td><input data-cell={`${i}-4`} className="num" inputMode="decimal" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} onKeyDown={(e) => onKey(e, i, 4)} aria-label={`Line ${i + 1} credit`} /></td>
                  <td>{lines.length > 2 && <button className="btn link" tabIndex={-1} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} aria-label={`Remove line ${i + 1}`}>✕</button>}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}><button className="btn link" onClick={() => addRowAndFocus(lines.length)}>+ Add line</button></td>
              <td className="num"><Money cents={debits} /></td>
              <td className="num"><Money cents={credits} /></td>
              <td />
            </tr>
            <tr className="balance-row">
              <td colSpan={3} className="muted small">Enter: next field · <kbd>=</kbd> in an amount: fill the balancing amount · <kbd>Ctrl</kbd>+<kbd>Enter</kbd>: post</td>
              <td colSpan={2} className={`num ${diff ? 'warn-text' : 'ok-text'}`}>{diff === 0 ? (debits ? 'In balance' : '') : `Out of balance ${formatCents(Math.abs(diff))} ${diff > 0 ? 'DR' : 'CR'}`}</td>
              <td />
            </tr>
          </tfoot>
        </table>
        <ErrorBox error={err?.message} details={err?.details} />
        {problems.some(Boolean) && <ul className="issues">{problems.map((p, i) => p && <li key={i} className="warning">Line {lines.indexOf(used[i]) + 1}: {p}</li>)}</ul>}
        <div className="je-actions">
          <button className="btn ghost" onClick={() => { setLines([blank(), blank()]); setReference(''); setDescription(''); setErr(null); }}>Clear</button>
          <button className="btn primary" disabled={!canPost} onClick={post}>{posting ? 'Posting…' : 'Post entry'}</button>
        </div>
      </section>
      <p className="muted small">Posted entries are never edited. If something is wrong, open it from Entries and click Reverse. Your unposted work is kept on this computer if you leave the page.</p>
    </div>
  );
}
