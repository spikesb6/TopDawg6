import { useState } from 'react';
import { href } from '../router.ts';
import { PageHead, useApp } from '../ui.tsx';

export function Learn() {
  const { meta, store } = useApp();
  const [q, setQ] = useState('');
  const s = q.trim().toLowerCase();
  const items = meta.glossary.filter((g) => !s || g.task.toLowerCase().includes(s) || g.terms.some((t) => t.includes(s)) || g.oldWay.toLowerCase().includes(s));
  return (
    <div className="page">
      <PageHead title="Old way → new way" sub={`Search for what you used to do in ${store.legacy_system || 'the old system'}. Every answer links straight to the screen.`} />
      <input className="search big" autoFocus placeholder="Try “schedule”, “daily doc”, “account inquiry”, “month end”…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search old terms" />
      <div className="translate">
        {items.map((g) => (
          <article key={g.id} className="card translate-card">
            <h3>{g.task}</h3>
            <div className="tr-cols">
              <div className="tr-old"><span className="label">Before</span><p>{g.oldWay}</p></div>
              <div className="tr-arrow" aria-hidden="true">→</div>
              <div className="tr-new"><span className="label">In Clutch</span><p>{g.newWay}</p>{g.keys && <p className="small"><kbd>{g.keys}</kbd></p>}</div>
            </div>
            <a className="btn ghost" href={href(g.route)}>Open it</a>
          </article>
        ))}
        {!items.length && <p className="muted">Nothing matches “{q}”. Try fewer words, or press <kbd>Ctrl</kbd>+<kbd>K</kbd> and type it.</p>}
      </div>
      <section className="card">
        <h2>Keyboard</h2>
        <p className="muted">Everything works without a mouse.</p>
        <table className="grid compact keys">
          <tbody>{meta.shortcuts.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody>
        </table>
      </section>
      {store.kind !== 'practice' && <p className="muted">Want to try things without touching the real books? Switch to the <strong>Practice Store</strong> from the store menu at the top left.</p>}
    </div>
  );
}
