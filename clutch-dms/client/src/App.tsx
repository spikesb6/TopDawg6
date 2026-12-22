import { ErrorBoundary } from './ErrorBoundary.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, setUserName, userName } from './api.ts';
import { go, href, useRoute } from './router.ts';
import { AppCtx, Dialog, ErrorBox, Loading, useApp, type Meta, type Store } from './ui.tsx';
import { Home } from './pages/Home.tsx';
import { SwitchCenter } from './pages/Switch.tsx';
import { JournalEntry } from './pages/JournalEntry.tsx';
import { Entries } from './pages/Entries.tsx';
import { GLInquiry } from './pages/GLInquiry.tsx';
import { Schedules } from './pages/Schedules.tsx';
import { TrialBalance } from './pages/TrialBalance.tsx';
import { Statement } from './pages/Statement.tsx';
import { Chart } from './pages/Chart.tsx';
import { Periods } from './pages/Periods.tsx';
import { Contacts } from './pages/Contacts.tsx';
import { Learn } from './pages/Learn.tsx';
import { Checklist } from './pages/Checklist.tsx';

interface NavItem { path: string; label: string; key?: string; words?: string }
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Switch', items: [
    { path: '', label: 'Home', key: 'h' },
    { path: 'switch', label: 'Switch Center', words: 'import convert migrate files' },
    { path: 'checklist', label: 'Cutover checklist', words: 'tasks plan' },
  ] },
  { group: 'Daily work', items: [
    { path: 'je', label: 'Journal entry', key: 'j', words: 'je post gj' },
    { path: 'entries', label: 'Entries', key: 'e', words: 'daily doc journal listing' },
    { path: 'gl', label: 'GL inquiry', key: 'l', words: 'account inquiry detail' },
    { path: 'schedules', label: 'Schedules', key: 's', words: 'control aging' },
  ] },
  { group: 'Reports', items: [
    { path: 'tb', label: 'Trial balance', key: 't', words: 'tb' },
    { path: 'fs', label: 'Financial statement', key: 'f', words: 'p&l statement doc' },
  ] },
  { group: 'Setup', items: [
    { path: 'coa', label: 'Chart of accounts', key: 'c', words: 'coa accounts' },
    { path: 'periods', label: 'Month end', key: 'm', words: 'close eom periods' },
    { path: 'vendors', label: 'Vendors', words: 'ap payee 1099' },
    { path: 'customers', label: 'Customers', words: 'ar' },
  ] },
  { group: 'Help', items: [
    { path: 'learn', label: 'Old way → new way', words: 'help translator glossary shortcuts' },
  ] },
];
const ALL_NAV = NAV.flatMap((g) => g.items);

function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--brand)" />
      <g stroke="var(--paper)" strokeWidth="2.6" strokeLinecap="round" fill="none"><path d="M10 9v14M16 9v14M22 9v7M10 16h12" /></g>
      <circle cx="22" cy="22" r="2.6" fill="var(--gold)" />
    </svg>
  );
}

export function App() {
  const route = useRoute();
  const [stores, setStores] = useState<Store[]>();
  const [meta, setMeta] = useState<Meta>();
  const [error, setError] = useState<string | null>(null);
  const [storeId, setStoreId] = useState<number>(() => Number(localStorage.getItem('clutch.store')) || 0);
  const [palette, setPalette] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: 'ok' | 'err' }[]>([]);
  const [askName, setAskName] = useState(!userName());
  const [newStore, setNewStore] = useState(false);

  const reloadStores = useCallback(() => {
    api<Store[]>('/stores').then(setStores).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    reloadStores();
    api<Meta>('/meta').then(setMeta).catch((e) => setError(e.message));
  }, [reloadStores]);

  const store = stores?.find((s) => s.id === storeId) ?? stores?.find((s) => s.kind === 'live') ?? stores?.[0];
  useEffect(() => { if (store) localStorage.setItem('clutch.store', String(store.id)); }, [store]);

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  // Keyboard: Ctrl+K or / opens the command bar; "G then X" jumps to a screen.
  useEffect(() => {
    let gAt = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); return; }
      if (e.key.toLowerCase() === 'g') { gAt = Date.now(); return; }
      if (Date.now() - gAt < 1200) {
        const item = ALL_NAV.find((n) => n.key === e.key.toLowerCase());
        if (item) { e.preventDefault(); go(item.path); }
        gAt = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (error) return <div className="boot"><ErrorBox error={`Clutch could not start: ${error}`} /></div>;
  if (!stores || !meta || !store) return <div className="boot"><Loading what="Starting Clutch" /></div>;

  const page = route.path[0] ?? '';
  const ctx = { store, meta, reloadStores, toast };

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <aside className="side">
          <a className="brand" href="#/"><Logo /><span>Clutch</span></a>
          <label className="store-pick">
            <span className="visually-hidden">Store</span>
            <select value={store.id} onChange={(e) => {
              if (e.target.value === 'new') { setNewStore(true); return; }
              setStoreId(Number(e.target.value)); go('');
            }}>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name}{s.kind === 'practice' ? ' (practice)' : ''}</option>)}
              <option value="new">+ Add a store…</option>
            </select>
          </label>
          <button className="search-btn" onClick={() => setPalette(true)}>
            <span>Go to anything…</span><kbd>Ctrl K</kbd>
          </button>
          <nav aria-label="Main">
            {NAV.map((g) => (
              <div className="nav-group" key={g.group}>
                <div className="nav-label">{g.group}</div>
                {g.items.map((n) => (
                  <a key={n.path} href={href(n.path)} className={page === n.path ? 'active' : ''} aria-current={page === n.path ? 'page' : undefined}>
                    {n.label}
                    {n.key && <kbd className="nav-key">G {n.key.toUpperCase()}</kbd>}
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <button className="me" onClick={() => setAskName(true)} title="Your name is recorded on everything you post">
            <span className="avatar">{(userName() || '?').slice(0, 1).toUpperCase()}</span>
            <span>{userName() || 'Set your name'}</span>
          </button>
        </aside>

        <main className="main" id="main">
          {store.kind === 'practice' && (
            <div className="practice-banner">
              <strong>Practice store.</strong> Try anything here. Nothing touches your real books.
            </div>
          )}
          <ErrorBoundary key={`${store.id}/${page}`}><Page page={page} route={route} /></ErrorBoundary>
        </main>
      </div>

      {palette && <CommandBar onClose={() => setPalette(false)} />}
      {askName && <NameDialog onClose={() => setAskName(false)} />}
      {newStore && <NewStoreDialog onClose={() => setNewStore(false)} onCreated={(id) => { setNewStore(false); reloadStores(); setStoreId(id); go('switch'); }} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>)}
      </div>
    </AppCtx.Provider>
  );
}

function Page({ page, route }: { page: string; route: ReturnType<typeof useRoute> }) {
  switch (page) {
    case '': return <Home />;
    case 'switch': return <SwitchCenter route={route} />;
    case 'checklist': return <Checklist />;
    case 'je': return <JournalEntry />;
    case 'entries': return <Entries route={route} />;
    case 'gl': return <GLInquiry route={route} />;
    case 'schedules': return <Schedules route={route} />;
    case 'tb': return <TrialBalance route={route} />;
    case 'fs': return <Statement route={route} />;
    case 'coa': return <Chart />;
    case 'periods': return <Periods />;
    case 'vendors': return <Contacts kind="vendors" />;
    case 'customers': return <Contacts kind="customers" />;
    case 'learn': return <Learn />;
    default: return <div className="page"><h1>Not found</h1><p><a href="#/">Go home</a></p></div>;
  }
}

interface Cmd { id: string; label: string; hint: string; run: () => void; score: number }

function CommandBar({ onClose }: { onClose: () => void }) {
  const { store, meta } = useApp();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [accounts, setAccounts] = useState<{ number: string; name: string; scheduled: number }[]>([]);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => { api<typeof accounts>(`/stores/${store.id}/accounts`).then(setAccounts).catch(() => {}); }, [store.id]);

  const results = useMemo<Cmd[]>(() => {
    const s = q.trim().toLowerCase();
    const out: Cmd[] = [];
    const match = (text: string) => {
      if (!s) return 1;
      const t = text.toLowerCase();
      if (t === s) return 100;
      if (t.startsWith(s)) return 60;
      if (t.split(/[^a-z0-9&]+/).some((w) => w.startsWith(s))) return 40;
      if (t.includes(s)) return 20;
      return 0;
    };
    for (const n of ALL_NAV) {
      const sc = Math.max(match(n.label), match(n.words ?? '') * 0.9);
      if (sc) out.push({ id: `nav-${n.path}`, label: n.label, hint: 'Screen', run: () => go(n.path), score: sc + 5 });
    }
    if (s) {
      for (const g of meta.glossary) {
        const sc = Math.max(match(g.task), ...g.terms.map((t) => match(t)));
        if (sc) out.push({ id: `g-${g.id}`, label: g.task, hint: `Old term → ${ALL_NAV.find((n) => n.path === g.route)?.label ?? 'Help'}`, run: () => go(g.route), score: sc });
      }
      for (const a of accounts) {
        const sc = Math.max(a.number.toLowerCase() === s ? 200 : a.number.toLowerCase().startsWith(s) ? 90 : 0, match(a.name) * 0.8);
        if (!sc) continue;
        out.push({ id: `a-${a.number}`, label: `${a.number} ${a.name}`, hint: 'GL inquiry', run: () => go('gl', { account: a.number }), score: sc });
        if (a.scheduled) out.push({ id: `s-${a.number}`, label: `${a.number} ${a.name}`, hint: 'Schedule', run: () => go('schedules', { account: a.number }), score: sc - 1 });
      }
      const m = s.match(/^(?:#|entry\s*|je\s*)(\d+)$/);
      if (m) out.push({ id: 'entry', label: `Entry #${m[1]}`, hint: 'Open entry', run: () => go('entries', { id: m[1] }), score: 300 });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 12);
  }, [q, accounts, meta.glossary]);

  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const pick = (c?: Cmd) => { if (!c) return; c.run(); onClose(); };

  return (
    <div className="scrim top" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Go to anything">
        <input
          autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Screen, old term (“daily doc”, “sched”), account number, or #entry"
          aria-label="Search" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={results[sel]?.id}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(x + 1, results.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
            if (e.key === 'Enter') { e.preventDefault(); pick(results[sel]); }
            if (e.key === 'Escape') onClose();
          }}
        />
        <ul id="palette-list" role="listbox" ref={listRef}>
          {results.map((r, i) => (
            <li key={r.id} id={r.id} role="option" aria-selected={i === sel} className={i === sel ? 'sel' : ''} onMouseEnter={() => setSel(i)} onMouseDown={(e) => { e.preventDefault(); pick(r); }}>
              <span>{r.label}</span><span className="hint">{r.hint}</span>
            </li>
          ))}
          {!results.length && <li className="none">Nothing matches “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}

function NameDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(userName());
  const save = () => { if (name.trim()) { setUserName(name); onClose(); } };
  return (
    <Dialog title="Who's using Clutch?" onClose={() => { if (userName()) onClose(); }} actions={<button className="btn primary" onClick={save} disabled={!name.trim()}>Save</button>}>
      <p>Your name goes on every entry you post, so the office always knows who did what.</p>
      <label className="field"><span>Your name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="e.g. Dana" maxLength={60} />
      </label>
    </Dialog>
  );
}

function NewStoreDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const [name, setName] = useState('');
  const [legacy, setLegacy] = useState('CDK');
  const [err, setErr] = useState<string | null>(null);
  const create = async () => {
    try { const r = await api<{ id: number }>('/stores', { body: { name, legacySystem: legacy } }); onCreated(r.id); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <Dialog title="Add a store" onClose={onClose} actions={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!name.trim()} onClick={create}>Add store and start the switch</button></>}>
      <ErrorBox error={err} />
      <label className="field"><span>Store name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Riverside Ford" /></label>
      <label className="field"><span>Switching from</span>
        <select value={legacy} onChange={(e) => setLegacy(e.target.value)}>
          <option>CDK</option><option>Reynolds</option><option>Dealertrack</option><option>Other</option>
        </select>
      </label>
    </Dialog>
  );
}
