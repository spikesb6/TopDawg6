import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type DB = DatabaseSync;

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'live' CHECK (kind IN ('live','practice')),
  legacy_system TEXT NOT NULL DEFAULT 'CDK',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','sale','cogs','expense')),
  department TEXT NOT NULL DEFAULT '',
  scheduled INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_by_switch INTEGER,
  UNIQUE (store_id, number)
);

CREATE TABLE IF NOT EXISTS journals (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE (store_id, code)
);

CREATE TABLE IF NOT EXISTS periods (
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  closed_at TEXT,
  closed_by TEXT,
  closed_by_switch INTEGER,
  PRIMARY KEY (store_id, period)
);

CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  journal_id INTEGER NOT NULL REFERENCES journals(id),
  date TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  switch_id INTEGER,
  reverses_entry_id INTEGER REFERENCES entries(id),
  reversed_by_entry_id INTEGER REFERENCES entries(id),
  posted_by TEXT NOT NULL DEFAULT '',
  posted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS entries_store_date ON entries (store_id, date);

CREATE TABLE IF NOT EXISTS entry_lines (
  id INTEGER PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  control TEXT NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL,
  item_date TEXT
);
CREATE INDEX IF NOT EXISTS lines_account ON entry_lines (account_id, control);
CREATE INDEX IF NOT EXISTS lines_entry ON entry_lines (entry_id);

CREATE TABLE IF NOT EXISTS legacy_history (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  switch_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  legacy_account TEXT NOT NULL,
  account_number TEXT NOT NULL,
  journal TEXT NOT NULL DEFAULT '',
  reference TEXT NOT NULL DEFAULT '',
  control TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS history_account ON legacy_history (store_id, account_number, date);

CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', zip TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', terms TEXT NOT NULL DEFAULT '', tax_id TEXT NOT NULL DEFAULT '',
  is_1099 INTEGER NOT NULL DEFAULT 0,
  switch_id INTEGER,
  UNIQUE (store_id, number)
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', zip TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  switch_id INTEGER,
  UNIQUE (store_id, number)
);

CREATE TABLE IF NOT EXISTS switches (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  source_system TEXT NOT NULL DEFAULT 'CDK',
  cutover_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','live')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  went_live_at TEXT,
  went_live_by TEXT,
  conversion_entry_id INTEGER
);

CREATE TABLE IF NOT EXISTS switch_files (
  id INTEGER PRIMARY KEY,
  switch_id INTEGER NOT NULL REFERENCES switches(id) ON DELETE CASCADE,
  dataset TEXT NOT NULL,
  filename TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  mapping TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_map (
  switch_id INTEGER NOT NULL REFERENCES switches(id) ON DELETE CASCADE,
  legacy_number TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('keep','map','ignore')),
  target_number TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  type TEXT,
  department TEXT NOT NULL DEFAULT '',
  scheduled INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (switch_id, legacy_number)
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  department TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  offset_days INTEGER NOT NULL,
  owner TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done')),
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  store_id INTEGER,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  actor TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
`;

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  // Columns added after the first release.
  const cols = (db.prepare('PRAGMA table_info(entry_lines)').all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes('item_date')) db.exec('ALTER TABLE entry_lines ADD COLUMN item_date TEXT');
  return db;
}

const depth = new WeakMap<DB, number>();

/** Runs fn in a transaction (nested calls use savepoints); rolls back on any error. */
export function tx<T>(db: DB, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  const sp = `sp${d}`;
  db.exec(d === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  depth.set(db, d + 1);
  try {
    const out = fn();
    db.exec(d === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return out;
  } catch (e) {
    db.exec(d === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  } finally {
    depth.set(db, d);
  }
}

export function audit(db: DB, storeId: number | null, actor: string, action: string, detail: unknown = '') {
  db.prepare('INSERT INTO audit_log (store_id, actor, action, detail) VALUES (?, ?, ?, ?)').run(
    storeId, actor, action, typeof detail === 'string' ? detail : JSON.stringify(detail),
  );
}

// node:sqlite returns null-prototype rows; these helpers give typed plain objects.
export function all<T>(db: DB, sql: string, ...params: (string | number | null)[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function one<T>(db: DB, sql: string, ...params: (string | number | null)[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function run(db: DB, sql: string, ...params: (string | number | null)[]) {
  return db.prepare(sql).run(...params);
}
