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
− Storage grows by one copy of the latest rows per project, log type and month (≈ 1–2k rows each; acceptable).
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
  action; pending projects are closed after approval.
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
