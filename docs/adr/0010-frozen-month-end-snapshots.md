# ADR-0010: Frozen month-end snapshots
- Status: Accepted
- Date: 2026-10-20
- Deciders: Product owner (decision D8), engineering team
- Supersedes: the "no snapshot table in data model v2" parts of ADR-0009 (Decision, last bullet) and ADR-0005 A5 (snapshot row)

## Context
With SharePoint sync the data changes every few minutes, and the Excel is the master: a row typed or corrected late changes
past months. Monthly reporting to management needs figures that **do not move** after the month is reported, and month-to-month
comparisons that stay reproducible. ADR-0009 had dropped the snapshot table because monthly progress can be derived from row dates;
the product owner decided to keep frozen month-end reports (docs/05 §10.8).

## Options considered
1. **Derive everything from current rows** (ADR-0009 as written). Simple, but past months change when the Excel changes.
2. **Store only KPI totals per month.** Small, but breakdowns and the row list behind a figure cannot be shown or exported later.
3. **Versioned snapshot per project + log type + month with KPIs, breakdowns and a copy of the latest rows.** Larger, but every
   closed figure can be explained, exported and audited.

## Decision
Option 3.
- **Snapshot** = (project, log type, month `YYYY-MM`, version). Holds: the full KPI summary of docs/05 §5 (incl. rejection rate vs
  the target in force), breakdowns by discipline, category/group, subcontractor, Location 2 (SD) and status, the 12-month
  monthly progress ending in that month, and a copy of every **L** row at closing time (all fields, custom fields, Overdue Days as
  read, source file eTag and last-saved time). Report date for date-based values = **last day of the month**.
- **Computed once by `packages/domain`** (`buildMonthEndSnapshot(rows, settings, month)`) from the last good data; the stored
  snapshot is never recomputed afterwards. Same function in the mock API now and in the backend `reporting` module later.
- **Closing:** [**changed by A1 below: closing is always manual, by an admin**]
  - automatic: a scheduled job at **23:59 on the last day of the month** in `SNAPSHOT_TIMEZONE` (default `Asia/Dubai`;
    close time `SNAPSHOT_CLOSE_TIME`, default `23:59`), for every project (including *pending* ones, so no gap appears once
    approved) and both log types; a held sync run (ADR-0008 A1) is not included;
  - manual: permission `snapshot:close` (role Technical Manager) while the month's only version is the automatic one
    (team assumption, docs/05 §10.8);
  - re-close: permission `snapshot:reclose` (admin) with a mandatory **reason**; creates a new version.
- **Read-only and audited:** versions are append-only (`version`, `closedAt`, `closedBy`, `trigger` AUTO | MANUAL | RECLOSE,
  `reason`). The newest version is shown; older ones stay readable in the audit trail. No update or delete endpoint exists.
- **Reading:** Progress and month-to-month comparisons read closed months; the current (open) month is computed live and
  flagged `live: true`. Portfolio closed-month figures = sum of that month's project snapshots, rates recomputed from the sums.
- **Export:** a closed month exports to **Excel** (SheetJS, `packages/importer` export) and **PDF** in Innovo branding; fonts and
  logos are bundled (no CDN, CONTRIBUTING.md §2b). Frontend phase: generated in the browser from the mock; backend later serves the
  same files.
- **Storage:** frontend phase in the mock API (IndexedDB) behind the same contract; backend tables `month_snapshot` (+ JSON KPI /
  breakdown documents) and `month_snapshot_row`, owned by the database engineer.

## Consequences
+ Reported months never change silently; every figure can be traced to the rows behind it and exported.
+ Late corrections are handled explicitly (manual close or admin re-close with a reason).
− Storage grows by one copy of the latest rows per project, log type and month (≈ 1–2k rows each; acceptable). [**Revisited by A7: up to 5,000 rows per project at 100 projects; stated limit and plan.**]
− Overdue Days in a snapshot is the Excel value as last saved before closing, not recomputed for the month end (ADR-0007 §4).
− [**Obsolete with A1: no automatic close, no scheduler.**] Needs a scheduler for the auto-close: pg-boss cron in the backend; in the frontend phase the mock closes a past month the first
  time it is opened after its close time (there is no server clock), and offers a "close now" action for demos.

## Amendments
**A1 (2026-10-20) — closing is always manual, by an admin** (product owner decision D10; docs/05 §10.8).
- **No automatic close**: no month-end cron, no `SNAPSHOT_TIMEZONE` / `SNAPSHOT_CLOSE_TIME` settings, no lazy auto-close in the
  mock. The Technical Manager close (`snapshot:close` for that role) is removed.
- `snapshot:close` and `snapshot:reclose` are both **admin** permissions; re-close still needs a reason and creates a new
  version. `trigger` is `CLOSE | RECLOSE`.
- An admin can close a month only after it has ended, for one project (both log types) or for all active projects in one
  action; pending projects are closed after approval (since 18 Dec 2026 no project is pending: no approval step).
- Ended months that are not closed are computed live and labelled **"not closed"**; admins get a reminder per open ended month
  (in-app banner; e-mail reminder optional with the notifications module).
- Consequence: no scheduler is needed for snapshots; a month can stay open if nobody closes it, which the reminder addresses.

**A2 (2026-10-20) — percentages** (decision D11, docs/05 §10.9): every snapshot stores, next to each count, the rate the
dashboard shows (same bases as the live KPIs), so a closed month displays and exports exactly what was reported.

**A3 (2026-10-20) — effective values, legacy rows and display scope** (Q9 answer / ADR-0012, ADR-0011, product owner rule R7).
- A snapshot freezes **effective values**: Technical Manager corrections active at closing time are applied. Each snapshot row also
  stores the Excel value and a "corrected in app" flag for every corrected field, plus `overdueSource` (EXCEL or CALCULATED).
- Rows of a project still on legacy data at closing time are included as they are (ADR-0011). Retired legacy rows are not.
  Months before the app existed are **not backfilled** from legacy data.
- **A2 is narrowed: percentages only in summaries**, in the stored shape and in the contracts. The snapshot's summary part (KPI
  tiles, breakdown bars) stores each rate next to its count and is shown in summary views (the dashboards and summary tile strips
  of closed months). The closed-month **detail** (row list, tables,
  exports' detail sheets) stores and shows counts and raw values as in Excel. Its only percentages are the ones the Excel template
  shows itself: approval rate and cumulative approval %.

## Amendment A1 (19 Nov 2026, product owner decisions D32 and D34)
Closed month-end snapshots stay read-only: they are never edited, and re-close keeps every version. They may be
**deleted only together with their whole project** (admin "Delete project", D34) or when the file that produced the rows
is purged (D32), inside one transaction that sets `app.purge` (migration `20261119110000_purge_guard`); the database
refuses any other delete and every update. The `project.deleted` / `file.deleted` audit entries (with counts, code and
name) are kept; `audit_log` itself stays append-only. Approved by the engineering team.

## Amendment A2 (20 Nov 2026, product owner D40–D41, ADR-0015)
- Snapshots stay per project, month and log type; **AB (As Built)** is a third log type with its own snapshots and versions.
- The portfolio figure of a closed month is the sum of the project snapshots **of one log type**; there is no combined
  SD + MS + AB figure (`combineSnapshots` callers pass one log type; the `byLogType` comparison is no longer shown).

**A4 (2026-12-15) — automatic draft, one confirmation, written report** (product owner decision of 14 Dec 2026;
replaces "closing is always manual" and "no scheduler" of A1).
- **Draft.** The job `reporting.month-end` (every six hours) makes a draft for the month that just ended, for every active
  project with an open log, **from the 1st to the 5th only**. A month still open after that (the first use of the app, a
  project that started in mid-month, a long outage) waits for an admin. Its figures stay **live**: what an admin sees is what confirming would freeze at that moment.
- **Confirm.** An admin (`snapshot:close`) checks the figures and a checklist, writes the optional notes and confirms with
  one click, which closes every open log of the project for that month. Closing one log alone stays possible in the API. The
  checklist (file saved after the month ended, no correction conflicts, no rows to review, notes written) only **warns**.
- **Automatic freeze.** A draft nobody confirms is frozen five days after it was made (1st → 6th; a worker that was down
  still gives the full five days from the day it drafts). These versions have `trigger = AUTO` and no `closedBy`. Only a month the job drafted is
  ever frozen this way: months that were already open when this shipped keep waiting for an admin.
- **Written report** (`month_reports` for the draft text, append-only `month_report_versions`): three texts (technical issues
  and how they were solved, actions taken, impact), the issues raised or closed in the month that name the project (ADR-0017
  A1), and the checklist. It is frozen in the same transaction as the last open log. It is one report per project and month,
  beside the snapshots, so the figures' tables and rules do not change. When a log gets data for a closed month later, the
  report is a draft again for admins until that log is closed too; everyone else keeps seeing the newest version.
- **Later changes.** Re-close works as before and also makes a new report version. Changing only the text of a closed month
  needs a reason and makes a new report version; the figures are not touched. The database refuses updates and deletes of
  versions (except the project purge).
- **Who sees what.** A draft is visible to admins only (404 for everyone else); a frozen report to everyone who can read the
  project's snapshots. PDF and Excel exports of a closed month include the newest frozen report.
- **Endpoints:** `GET | PUT /api/projects/{projectId}/month-reports/{month}`; `GET /months/awaiting-close` gains
  `autoFreezeOn`. The web app has one place for closing, **Month-end** (`/month-end`, admins); Progress links to it and keeps
  re-close.

**A5 (2026-12-15) — old months closed together as a baseline** (product owner decision of 15 Dec 2026).
- A project that starts with the app has months that ended long before. An admin (`snapshot:close`) closes every waiting month
  of one project **up to a chosen month** in one step, with one reason: `POST /api/projects/{projectId}/months/baseline`.
- The figures are those of the log **as it is on that day**, cut at the end of each month, not what was known then. So each
  version has `trigger = BASELINE` and the app, the PDF and the Excel file say "Reconstructed at go-live".
- Only the logs that wait are closed; months closed already do not change. The months are closed oldest first, each in its own
  transaction: after an error the months done so far stay closed and the same request goes on from there.
- The written report of such a month has no notes unless a draft had some; notes can be added later with a reason (A4).
- A later re-close of such a month is a normal `RECLOSE` version; the baseline version stays in the history.

**A6 (2026-12-16) — the figures of the month's last day** (product owner decision of 16 Dec 2026; replaces "as it is at closing
time" of the Decision and the first point of A5).
- A live review found that old months closed together all held the same totals, and a November closed on 16 December held
  December's submissions. A closed month now holds the log **as it stood on its last day**, worked back from the dates of the
  rows (`rowsAsAt` in `packages/domain`, docs/05 §20). The figures, the change since the month before and the frozen row list
  use the same rows.
- What the dates cannot tell (values other than dates and codes, rows deleted from the Excel since) is as it was on the day of closing.
- Versions stored before this change stay as they are. A re-close makes a new version under this rule.
- Considered: keeping the figures of the closing day with a label. Rejected: a reader compares months, and late closing is normal.
- The running month still cannot be closed; an interim report was offered and declined.

**A7 (2026-12-21) — storage growth of the frozen rows: keep the table with a stated limit, plan the move before 100 projects.**
- **Context.** The Consequences above accepted "≈ 1–2k rows each". ADR-0029 now targets **100 projects × 5,000 rows**
  (220k–500k live rows). Each close copies every `L` row of the log, with its full register row as JSON, into
  `month_snapshot_rows`; the table is append-only (no retention, no partitioning), and a re-close or a baseline close
  adds a full copy of the log again.
- **Volume (estimate, not measured).**

  | Input | Low | High |
  |---|---|---|
  | live rows, 100 projects (ADR-0029) | 220,000 | 500,000 |
  | of which `L` (about 75 %; older revisions are `S`) | 165,000 | 375,000 |
  | bytes per frozen row on disk (JSONB `data` 1.2–1.6 KB + columns + two indexes and the key) | 1.5 KB | 2 KB |
  | **per month** (every log closed once) | **0.25 GB** | **0.75 GB** |
  | **per year** (+ about 10 % re-closes) | **3.3 GB** | **10 GB** |
  | once at go-live: baseline close of 12 old months (A5) | 3 GB | 9 GB |

  At today's 40 projects (89k rows, ADR-0020) it is about 1.6 GB a year. The rest of the database is under 5 GB.
  Measure with `SELECT pg_size_pretty(pg_total_relation_size('month_snapshot_rows'));` after the first month closed on
  the 100-project data set, and replace the estimate here.
- **Options.** (a) Keep the table; storage auto-grow, a size alert and a stated limit. (b) Store each snapshot's rows as
  one compressed, immutable document behind `StoragePort` (JSON compresses about tenfold), keeping only the columns the
  closed-month detail filters on in SQL. (c) Partition the table by month. (c) keeps every byte in the database and
  in its backups, so it helps maintenance, not size; it is not pursued.
- **Decision: (a) now.**
  - Azure: the server's storage auto-grows (`infra/azure/modules/postgres.bicep`, `autoGrow: 'Enabled'`, 32 GiB to
    start; it never shrinks) and the `pg-storage` alert fires above `pgStoragePercent` (85 %, `modules/monitoring.bicep`).
    Single VM / on-prem: IT's disk alert on the PostgreSQL volume, same threshold.
  - Monthly check (after the month is closed): the size query above, noted with the date.
  - **Stated limit:** (a) holds while `month_snapshot_rows` is under **10 GB** and the app has at most **60 active
    projects**. Whichever comes first starts the work on (b).
- **Plan: (b) before 100 projects.** A snapshot's rows become one gzip JSON document per snapshot version
  (`snapshots/<projectId>/<logType>/<month>/v<version>.json.gz`), written in the close transaction's after-commit step
  and referenced from `month_snapshots`; the filter columns (`seq`, `submittal_ref`, `rev`, `status`, `discipline`,
  `subcontractor`) stay in SQL; old versions are moved by a one-off job, then the `data` column is dropped (contract
  migration). The append-only and purge rules (A1 of 19 Nov) apply to the document as to the rows. A new ADR records it.
- **Consequences.** + Nothing changes for users or the code now; the growth is watched and has a trigger. − Storage and
  backups grow by the full copy every month until (b) ships; a 30-day point-in-time restore window holds every byte.
