import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatCents } from '../../shared/money.ts';
import { ApiError } from './api.ts';

export interface Store { id: number; name: string; kind: 'live' | 'practice'; legacy_system: string; switch_status: 'draft' | 'live' | null }
export interface Meta {
  today: string; departments: string[];
  glossary: { id: string; task: string; terms: string[]; oldWay: string; newWay: string; route: string; keys?: string }[];
  shortcuts: [string, string][];
  datasets: { dataset: string; name: string; why: string; required: boolean }[];
}

export const AppCtx = createContext<{ store: Store; meta: Meta; reloadStores: () => void; toast: (msg: string, kind?: 'ok' | 'err') => void }>(null!);
export const useApp = () => useContext(AppCtx);

/** Loads data and reloads when deps change. Errors are shown, never swallowed. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: string | null; loading: boolean; reload: () => void; setData: (t: T) => void } {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    fn().then((d) => { if (live) { setData(d); setError(null); } })
      .catch((e: Error) => { if (live) setError(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return { data, error, loading, reload, setData };
}

export function Money({ cents, blankZero, drcr, className = '' }: { cents: number; blankZero?: boolean; drcr?: boolean; className?: string }) {
  if (blankZero && cents === 0) return <span className={`money ${className}`} />;
  if (drcr) {
    return <span className={`money ${cents < 0 ? 'cr' : ''} ${className}`}>{formatCents(Math.abs(cents))}{cents < 0 ? ' CR' : ''}</span>;
  }
  return <span className={`money ${cents < 0 ? 'neg' : ''} ${className}`}>{formatCents(cents)}</span>;
}

export function PageHead({ title, sub, actions, crumb }: { title: string; sub?: ReactNode; actions?: ReactNode; crumb?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {crumb && <div className="crumb">{crumb}</div>}
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {actions && <div className="head-actions">{actions}</div>}
    </header>
  );
}

export function ErrorBox({ error, details }: { error: string | null | undefined; details?: unknown }) {
  if (!error) return null;
  const list = Array.isArray(details) ? (details as unknown[]).filter((d) => typeof d === 'string' && d !== error) as string[] : [];
  return (
    <div className="alert err" role="alert">
      <strong>{error}</strong>
      {list.length > 0 && <ul>{list.map((d) => <li key={d}>{d}</li>)}</ul>}
    </div>
  );
}

export function Loading({ what = 'Loading' }: { what?: string }) {
  return <div className="loading" aria-live="polite">{what}…</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}

export type Tone = 'pass' | 'warn' | 'fail' | 'skip' | 'info';
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill ${tone}`}>{children}</span>;
}

export function StatusIcon({ tone }: { tone: Tone }) {
  const label = { pass: 'Passed', warn: 'Needs a look', fail: 'Must fix', skip: 'Not started', info: 'Info' }[tone];
  const glyph = { pass: '✓', warn: '!', fail: '✕', skip: '–', info: 'i' }[tone];
  return <span className={`status-icon ${tone}`} role="img" aria-label={label} title={label}>{glyph}</span>;
}

/** Downloads rows as a CSV file Excel opens cleanly. */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const dollars = (c: number) => (c / 100).toFixed(2);

export function ExportButton({ onClick }: { onClick: () => void }) {
  return <button className="btn ghost" onClick={onClick} title="Download for Excel">Export CSV</button>;
}

export function PrintButton() {
  return <button className="btn ghost" onClick={() => window.print()}>Print</button>;
}

export function Dialog({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus(); };
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        <div className="dialog-body">{children}</div>
        {actions && <div className="dialog-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function errMsg(e: unknown): { message: string; details?: unknown } {
  if (e instanceof ApiError) return { message: e.message, details: e.details };
  return { message: e instanceof Error ? e.message : String(e) };
}

export function DateInput({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id: string }) {
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input id={id} type="date" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  );
}

export const monthStart = (d: string) => `${d.slice(0, 8)}01`;
export const yearStart = (d: string) => `${d.slice(0, 4)}-01-01`;
export const TYPE_LABEL: Record<string, string> = { asset: 'Asset', liability: 'Liability', equity: 'Equity', sale: 'Sale', cogs: 'Cost of sale', expense: 'Expense' };
