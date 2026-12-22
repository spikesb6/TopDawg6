# Clutch

Dealership accounting built around the hardest part of leaving a legacy DMS: **the switch.**
Bring the old system's export files in as they are, keep your account numbers and control
numbers, prove everything ties out to the penny before go-live, and keep your history
searchable afterwards. Accounting gets the same daily work in a faster, keyboard-first tool.

Plan and design: [docs/DESIGN.md](docs/DESIGN.md).

## Run it

Needs Node 22.13 or newer (uses the built-in `node:sqlite`; no database server).

```bash
cd clutch-dms
npm install
npm run build      # build the web app once
npm start          # http://localhost:4400
```

For development with hot reload: `npm run dev` (web on :5173, API on :4400).

The first start creates `data/clutch.db` with a **Practice Store**: a realistic chart of
accounts and three months of deals, ROs, payables and payroll to train on. Set
`CLUTCH_DB=/path/file.db` to put the database elsewhere, and `PORT` to change the port.

## Try the switch in two minutes

1. Store menu (top left) → **Add a store…** → name it → **Start the switch** with cutover `2026-11-30`.
2. **Use sample files** (or drop in the files from [`samples/`](samples/)). These are realistic
   legacy exports: fixed-width reports with page headers, trailing-minus negatives, grouped rows,
   quoted CSV and tab-delimited.
3. Click through **Check columns → Match accounts → Tie out**. The tie-out catches the one
   schedule that is deliberately $125.00 off.
4. **Go live**. Then open Schedules (account 222 shows the `UNRECONCILED` item), GL inquiry
   (old-system history under current activity), and **Parallel month** (drop the trial balance
   in again: all 41 accounts match).

## What's in v1

| Area | What it does |
| --- | --- |
| Switch Center | Reads CSV, tab, pipe and fixed-width report files; detects which file is which; auto-matches columns from legacy header names; account map (keep, renumber, combine, drop); tie-out report; one-click go-live; rollback until live work starts; parallel-month comparison |
| Ledger | Double-entry in integer cents; posted entries are never edited (reverse instead); scheduled accounts require control numbers; closed months refuse postings; every change recorded with who and when |
| Reports | Trial balance, GL inquiry with running balance and legacy history, schedules with FIFO aging, departmental financial statement, journal listing. Every report exports to CSV and prints |
| Learning | Practice store, old way → new way translator, command bar (Ctrl+K) that understands old terms and account numbers, G-key shortcuts, cutover checklist by department |

Not in v1 (see the roadmap in the design doc): sign-in and roles, bank reconciliation,
AP checks and 1099 forms, direct API pulls from the old vendor, automatic posting from deals,
ROs and parts tickets. The name on each posting comes from the name a person enters in the app;
real sign-in comes in v1.1, so treat this build as a pilot, not production books.

## Tests

```bash
npm test           # 63 tests: parsing, posting rules, reports, and the full switch on the sample files
npm run typecheck
```

The switch tests run the generated sample exports end to end and assert that the trial
balance after go-live matches the legacy trial balance exactly, that schedule aging survives
the switch, and that rollback leaves nothing behind.

`npm run samples` regenerates `samples/` from the simulator (`server/sim.ts`).

## Layout

```
server/            Express API + SQLite
  ledger/          posting rules, periods, reports
  migrate/         parse, profiles (header synonyms), normalize, switch (tie-out, go live, rollback, parallel)
  sim.ts           deterministic dealership simulator (practice store and samples)
client/src/        React app (no UI framework), one file per screen in pages/
shared/            money/date parsing and the old-way glossary, used by both sides
samples/           legacy export files for demos and tests
test/              Vitest
```

Clutch is an independent product. CDK, Reynolds and Dealertrack are named only as systems
a store may be switching from.
