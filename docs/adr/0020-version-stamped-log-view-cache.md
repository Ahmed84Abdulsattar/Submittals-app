# ADR-0020: Version-stamped cache of computed log views
- Status: Accepted (26 Nov 2026); implemented in 1.2.1 as written in amendment A1 (17 Dec 2026)
- Date: 2026-11-26
- Deciders: architect; backend engineer (author); database engineer for the migration

## Context
D68 (performance test, 40 projects / 89k rows): the API is CPU-bound. Every register, KPI and portfolio request loads a whole log
(or every log of the portfolio), applies the corrections and evaluates every row with packages/domain (~160–240 ms CPU
per project request), then shows 50 rows. Portfolio requests held the 10-connection pool for seconds (P2028) and the
process reached 3.0 GB RSS (Azure limit 2 GiB). The D68 guards (concurrency cap, pool sizing, 503 SERVICE_BUSY) stop
the overload; they do not remove the repeated work. The same evaluated rows are recomputed for every request although
they change only when a sync, a correction or a project setting changes them, or when the business day changes.
The API and the worker are separate processes (ADR-0014): a sync in the worker cannot notify an in-process cache of the
API without a cross-process signal.

## Decision
1. **What is cached.** Per (projectId, logType, load scope) the evaluated `RowView[]` and the project settings they were
   evaluated with, keyed by (stamp, business date). Only outputs of packages/domain are stored: no rule logic in the
   cache. The business date comes from the same `Clock` (BUSINESS_TIME_ZONE) the domain rules use, never the UTC date.
2. **The stamp: a `log_versions(project_id, log_type, version bigint)` table**, bumped by statement-level triggers with
   transition tables on `submittal_rows` and `corrections` (one bump per (project_id, log_type) that actually changed)
   and on the reference tables, location values and project settings (those bump every log of the affected projects).
   The trigger functions are `SECURITY DEFINER` with a pinned `search_path`; the table has `ENABLE` + `FORCE ROW LEVEL
   SECURITY` and grants like the other tables (rls.int.test stays green). Expand-only migration by the database
   engineer. No new contention: writes to a log already hold its advisory lock (ADR-0012, risk R-DB1). A catalog test
   fails when a table that feeds the evaluated rows (rows, corrections, reference tables, location values, project
   settings) has no bump trigger, so the stamp stays exact when a table is added later.
3. **Where it is checked.** A port in `submittals/application` (adapter in `infrastructure/`), used by `RowViewLoader`
   (`forProject`, `forProjects`) and `SubmittalReports.loadProjectsRows`. One statement reads the stamps of all
   requested ids; hits are served, only the misses are batch-loaded. `reporting` keeps using submittals' `index.ts`.
4. **Race rule.** The stamp is read BEFORE the misses are loaded and each entry is stored under that stamp; never under
   a stamp read after the load. A write in between costs one extra recompute, never a stale entry under a newer stamp.
   A test covers it.
5. **RLS invariant.** Serving a hit skips the database, so it skips RLS. That is safe only while the `submittal_rows` and
   `corrections` policies filter by project membership alone (the evaluated rows of a project are the same for every
   user who may see it). A test fails if those policies reference anything beyond project membership. The project
   scope check (visible project ids, 404) still runs before any id is served.
6. **Memory bounds.** One LRU per process, bounded by total cached rows (VIEW_CACHE_MAX_ROWS, about 120k rows ≈
   150–250 MB at 1.5–2 KB per evaluated view), sized against the 2 GiB container. Entries are frozen and shared, never
   copied per request. A 10-minute TTL is a safety net only. A log line / metric reports hits, misses and evictions.

## KPI summary tables (database option A, next iteration)
Summary tables may replace the KPI materialized views (`mv_kpi_latest`, `mv_kpi_monthly`) under three conditions set
by the architect (26 Nov 2026):
1. **One place for KPI rules.** The summary values are written by the use case from packages/domain outputs (the same
   evaluated rows the views and reports use), never by new SQL aggregation (CONTRIBUTING.md 4.6).
2. **Rebuilt with every write that changes effective values**: sync, correction create / withdraw / resolve, project
   settings. Rebuilt under the per-log advisory lock (ADR-0012, risk R-DB1), in the same transaction, which also bumps
   `log_versions`.
3. **Security and compatibility.** RLS ENABLE + FORCE and grants on the new tables. `v_kpi_*` keep their columns and
   `security_barrier`. Migrations are expand / contract.

## Options considered
- **Stamp from timestamps** (`max(updated_at)` + `count(*)` of rows and corrections per project + log, plus project and
  reference-set `updated_at`): no migration, but inexact (a Lists change that does not touch the set row is missed) and
  the counts need their own index. Rejected.
- **In-process invalidation by events**: the worker's syncs never reach the API process. Rejected (a PostgreSQL
  LISTEN/NOTIFY adapter could carry them, but the stamp table is exact without it).
- **Counts from the KPI views for the portfolio**: KPIs must come from packages/domain on effective rows (CONTRIBUTING.md 4.6,
  ADR-0012). Rejected.

## Consequences
- Repeated reads of an unchanged log cost one stamp query instead of a full load and evaluation.
- A new day is a full recompute of what is asked (calculated columns depend on the report date).
- Each api replica has its own cache, so the hit rate is per replica; acceptable at a maximum of 2 replicas.
- Later and separate: paging the project register in SQL (it loads the whole log to show 50 rows) needs its own note,
  because filters on derived values must still match packages/domain.

## Amendment A1 (17 Dec 2026): as built in 1.2.1
Where this differs from the text above, this amendment applies.
1. **The stamp is the log version, the project settings and the business day together.** Only `submittal_rows` and
   `corrections` bump `log_versions`. The settings (reference lists, locations, review days) are read for every request
   anyway, so a hash of them is part of the stamp instead of triggers on every reference table: nothing can be forgotten
   when a table is added.
2. **A version comes from a sequence**, so a number is never given twice, not even after a rollback.
3. **One evaluated copy per log**, with every row of it (live, retired, removed), and not one per load scope: the groups are
   evaluated apart, so a screen only selects. The same copy answers the register, the exports, the KPIs and the reports.
4. **The right to see a log is checked on every request**: a caller reads the versions of the logs under row-level
   security. No version, no answer from the cache.
5. **No environment variable.** 120,000 rows per process and 10 minutes are constants in `log-cache.ts`; no metric was added.
6. **A sync, a correction and the reclassification never use the cache** (`RowViewLoader.fresh`, `forRef`): they compare
   rows they have not committed yet.
7. **KPI counts per log.** The table `kpi_latest_counts` replaces `mv_kpi_latest`; `mv_kpi_monthly` had no reader and is
   gone. `refresh_log_kpis(project, log type)` counts one log again in the transaction that changed it, so an import no
   longer grows with the number of projects and two projects never wait for each other. Condition 1 above is relaxed: the
   counts keep the SQL grouping of the view they replace. It groups columns that packages/domain already calculated and
   stored (status, latest revision, overdue days) and applies no rule of its own; the rate is still calculated in
   packages/domain. `v_kpi_latest` is a `security_invoker` view, so the policies of the table decide.
