# Clutch DMS: plan and design

**The problem.** Most franchise dealerships run on CDK. Many stay because leaving is
painful, not because they like it. The legacy system runs on an old Linux/terminal base,
the data sits behind report screens, and getting out means exporting years of files and
retraining everyone. Accounting pushes back hardest, and for good reasons:

1. **Their data has to come over to the penny.** The trial balance, every schedule
   (contracts in transit, vehicle inventory, receivables, floor plan), and the open items
   behind them must tie out on day one, or month-end falls apart.
2. **The export files are messy.** Legacy reports are often "printed to file": fixed-width
   text with page headers, dashed rule lines, totals, and negatives written as `1,234.56-`
   or `(1,234.56)` or `1,234.56CR`.
3. **They lose their history.** After cutover the store still needs last year's entries for
   audits and questions. Today that usually means paying to keep read-only access to the
   old system.
4. **They have to relearn everything.** New screens, new words, new keystrokes, during the
   busiest part of the month.

**The promise.** Clutch is a dealership accounting system built around the switch itself:
bring your files as they are, keep your account numbers and control numbers, prove that
everything ties out before you go live, keep your history searchable, and use the words
you already know.

---

## 1. Who it serves

| Person | What they need from the switch | What Clutch gives them |
| --- | --- | --- |
| Controller / office manager | Proof that the books came over right; a safe go-live date | Tie-out report, go-live gate, parallel-month comparison, rollback before live work starts |
| Staff accountant / AP / AR clerk | Same daily work without slowing down | Same account numbers and control numbers, keyboard-first journal entry, schedules, "old way → new way" translator |
| Dealer principal / GM | Low risk, low disruption | Practice store to train on, cutover checklist by department, clear go/no-go status |
| Other departments | Know what they must do and when | Checklist items per department with dates relative to cutover |

## 2. Principles

1. **Nothing to relearn that doesn't need relearning.** Keep account numbers, control
   numbers, journals, schedules and dealership vocabulary. Search by old terms.
2. **Take files as they are.** CSV, tab-delimited, or fixed-width report text. Detect the
   type of file, find the columns, read legacy number formats. Never ask the office to
   clean files in Excel first.
3. **Prove it before go-live.** A switch is "ready" only when the trial balance balances and
   every difference is visible. Differences are never hidden; they land in a clearly named
   place (`UNRECONCILED` control) for cleanup.
4. **Real accounting rules.** Double-entry, integer cents, posted entries are never edited
   (fix with a reversal), closed months are locked, scheduled accounts require a control
   number.
5. **Everything exports.** Every report downloads as CSV for Excel.

## 3. The switch, step by step

The **Switch Center** walks the office through six steps. Each step shows plain status:
done, needs attention, or not started.

| Step | What the user does | What Clutch does |
| --- | --- | --- |
| 1. Bring your files | Drops in the legacy exports | Detects the format (CSV / tab / fixed-width), strips page headers, rules and totals, and guesses which file is which (chart of accounts, trial balance, schedules, GL detail, vendors, customers) |
| 2. Check columns | Confirms or fixes column matches | Auto-matches columns using legacy header names (`ACCT`, `CNTL#`, `JRNL`, `REF#`, …) and shows a preview |
| 3. Match accounts | Usually nothing: "keep my numbers" is the default | Builds an account map from the chart plus every account seen in other files. Supports renumbering and consolidating (two old accounts → one new) |
| 4. Tie out | Reviews the report | Checks the TB balances, every scheduled account against its open items, GL history entries balance, no unmapped accounts with a balance |
| 5. Go live | Clicks "Go live" | Creates accounts, posts one balanced conversion entry (broken out by control number for scheduled accounts), loads vendors, customers and GL history, locks the conversion month |
| 6. Parallel month | Uploads the old system's month-end TB | Compares it account by account with Clutch's TB for the same date |

**Rollback.** Until anyone posts live work after the cutover date, the whole switch can be
undone in one click and redone with corrected files.

### Files Clutch reads (v1)

| File | Required | Key fields |
| --- | --- | --- |
| Chart of accounts | Yes | account, description, type, department, schedule flag |
| Trial balance at cutover | Yes | account, balance (or debit/credit) |
| Schedules / open items | Recommended | account, control, date, reference, amount |
| GL detail (history) | Optional | date, account, journal, reference, control, description, amount |
| Vendors | Optional | number, name, address, phone, terms, tax ID, 1099 |
| Customers | Optional | number, name, address, phone, email |

Number formats read: `1234.56`, `1,234.56`, `-1,234.56`, `1,234.56-`, `(1,234.56)`,
`$1,234.56`, `1,234.56CR`, `1,234.56 DR`. Dates: `MM/DD/YY`, `MM/DD/YYYY`, `YYYY-MM-DD`,
`MMDDYY`, `MMDDYYYY`, `DD-MON-YY`.

## 4. Accounting core

- **Chart of accounts:** number, name, type (asset, liability, equity, sale, cost of sale,
  expense), department (new, used, service, parts, body shop, F&I, admin), scheduled flag.
- **Journals:** short codes the office already uses (GJ, CR, CD, SJ, PR, CNV…), editable.
- **Entries:** date, journal, reference, description, lines (account, control number,
  memo, amount). Amounts are integer cents, debit positive. Must balance. Posted entries are
  read-only; the fix is a reversing entry. Every entry records who posted it and when.
- **Periods:** months are open or closed; closed months refuse postings.
- **Reports:** trial balance, GL inquiry (beginning balance, running balance, plus legacy
  history underneath), schedules by control number with aging, departmental financial
  statement, journal listing. All export to CSV and print cleanly.

## 5. Learning the new system

- **Practice store.** A sandbox store with a realistic chart and a few months of activity.
  Train there first; nothing touches the live books.
- **Old way → new way translator.** Search for what you used to do ("pull a schedule",
  "account inquiry", "daily doc") and get where it lives now and the keys to get there.
- **Command bar (Ctrl+K).** Type a screen name, an old term, or an account number
  ("2310") to jump straight to its GL inquiry.
- **Keyboard-first entry.** Journal entry grid: Enter moves forward, `=` fills the amount that
  balances the entry, Ctrl+Enter posts. No mouse required.
- **Cutover checklist.** Accounting, F&I, service, parts, payroll and IT tasks with dates
  relative to the cutover date, owners and status.

## 6. Architecture

```
clutch-dms/
  server/            Node 22 + TypeScript (run with tsx), Express 5, SQLite (node:sqlite)
    db.ts            schema + store setup
    ledger/          posting rules, reports (TB, GL, schedules, statements), periods
    migrate/         parse (CSV/TSV/fixed-width), profiles (field synonyms), mapping,
                     validation, tie-out check, commit/rollback, parallel compare
    routes.ts        REST API under /api
    seed.ts          practice store + checklist templates
  client/            React 19 + Vite, plain CSS, no UI framework
  samples/           realistic legacy export files for demos and tests
  test/              Vitest: parsing, tie-out, commit, posting rules, parallel compare
```

- **One SQLite file per install** (`data/clutch.db`), multi-store (dealer groups and the
  practice store are separate stores in the same file). SQLite keeps a pilot install to a
  single process with zero setup; the data layer is plain SQL so moving to Postgres for
  hosted multi-tenant is a contained change.
- **Raw uploaded files are kept** with the switch, so the tie-out can always be re-run and
  audited against exactly what was imported.
- **Money is integer cents** end to end. Parsing converts strings to cents without
  floating point.

### Data model

`stores`, `accounts`, `journals`, `periods`, `entries`, `entry_lines`,
`legacy_history`, `vendors`, `customers`, `switches`, `switch_files`, `account_map`,
`checklist_items`, `audit_log`.

## 7. Roadmap after v1

| Phase | Scope |
| --- | --- |
| v1 (this build) | Switch Center, GL core, schedules, reports, practice store, translator, checklist |
| v1.1 | Sign-in with roles (controller, accountant, clerk, read-only), approvals for entries over a limit |
| v1.2 | Bank reconciliation, AP invoices and checks, 1099s |
| v1.3 | Direct pulls through the vendor's partner API (where the store authorizes it) instead of file exports; streaming import for very large GL history |
| v2 | Deals, repair orders and parts tickets posting automatically into the GL; OEM financial statement formats |

## 8. Risks and how the design answers them

| Risk | Answer |
| --- | --- |
| Export formats vary by store and version | Header synonyms + fixed-width column finder + manual column override; raw file kept for re-parse |
| Schedules don't tie to GL at cutover (common) | Go-live is not blocked; the difference posts to control `UNRECONCILED` so it shows on the schedule for cleanup |
| Staff fear of a wrong go-live | Practice store, tie-out gate, rollback until live work starts, parallel-month comparison |
| Losing history | GL detail imported as searchable legacy history beside current activity |
