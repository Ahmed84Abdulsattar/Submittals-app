# ADR-0030: Portfolio KPIs and subcontractor pages from a KPI digest per log
- Status: Accepted (18 Dec 2026)
- Date: 2026-12-18
- Deciders: architect (author); lead; backend engineer; database engineer for the migration
- Builds on ADR-0029 (register index, its stamp, guard and writer), ADR-0020 A1 (log cache), ADR-0010 (snapshots)

## Context
`GET /portfolio/kpis` (`reporting/application/get-kpis.ts:55`) and the three subcontractor endpoints
(`subcontractors.ts:72`: directory, profile, logs) call `loadProjectInputs` -> `loadProjectsRows` for every visible project:
all rows of one log type, corrections applied, evaluated, held together, to answer a few hundred numbers. Only the project
list reads `kpi_latest_counts`. At 100 projects x 5,000 rows this is the same memory problem ADR-0029 removes for the
register; the subcontractor "logs" endpoint does it three times in one request.

What the rules need (read in `packages/domain/src/kpi`):
- **Filters.** `KpiFilter` has discipline, group, category, subcontractor, Location 1-3 and a date range (D5), in any
  combination. A stored tally grouped by all of them is the rows again; a day-exact date range cannot be pre-grouped at all.
- **Not only latest rows.** Monthly progress counts every revision and ignores the date range; review times count every
  answered revision; revision states count every row; the subcontractor performance reads the earlier revisions of the
  selected submittals whatever their dates.
- **Order matters.** Labels are the first spelling seen, aliases are "most frequent first, ties first seen", bars not in the
  Lists keep first-seen order under a stable sort. A SQL `GROUP BY` loses that order.
- **Today.** Late vs plan and the calculated overdue of legacy rows depend on the report date. Monthly progress does not,
  if counts are kept per month and the 12-month window is cut when read.
- The portfolio result is defined over the rows of all projects in project order, each row evaluated with its own project's
  settings, labels and order from `mergeDisplaySettings`. `mergeKpiSummaries` (snapshots, ADR-0010) merges finished
  summaries and is not guaranteed to give the same bars and labels, so it cannot be the live path.

## Decision
### 1. The unit is a KPI digest of one project and one log, defined in packages/domain
A **`KpiDigest`** is what the KPI rules have counted for one project's rows of one log type, for one report date and one
`KpiFilter`, before anything is divided or put in display order. It holds integers and strings only (no rate, no average),
and every list is in first-seen row order:

| Part | Content | Serves |
|---|---|---|
| `states` | rows by L / S / X (population: not retired, filter applied) | `revisionStates` |
| `tally` | the `Tally` of the counted (latest) rows | tiles, bases, overdue ages, status counts, rejection, clear copy, per-project tiles |
| `dimensions` | for discipline, group, category, subcontractor, Location 2: `{ key, label, tally }[]` | the five bar lists, status by group / category |
| `subcontractor` | per subcontractor key: `{ key, label, tally, mergedName, spellings with counts }` | subcontractor bars and table, directory |
| `subcontractorFigures` | the same with the subcontractor filter LEFT OUT (what a subcontractor page compares with), plus every key that names them, `{ reviewedRev0, approvedRev0, submitted, rounds }` and counts per month | profile, logs, performance, ranking |
| `months` | per calendar month: rows submitted, rows approved; every revision, date range ignored, ALL months | monthly progress (window cut when read) |
| `reviews` | all / Rev 0 / resubmission and per discipline `{ key, label }`: answered, sum of days, in time; `undated` | review times |

Three groups of pure functions in `packages/domain/src/kpi` (new files; they reuse `selectRows`, `isCounted`, `addRow`,
`emptyTally`, `tilesOf`, `toBar`, `rejectionOf`, `sharesOf`, `overdueAgesOf`, `ratio`, `mergeDisplaySettings`):
- `digestOf(project: ProjectRows, options: KpiOptions): KpiDigest` selects exactly as today's functions do (with the date
  range for tally, dimensions, reviews and the latest rows of the performance; without it for `months` and for the earlier
  revisions of the performance).
- Results from digests **in project order**: `kpiSummaryOfDigests`, `subcontractorKpisOfDigests`,
  `monthlyProgressOfDigests`, `reviewTimesOfDigests`, `subcontractorDirectoryOfDigests`, `subcontractorProfileOfDigests`,
  `subcontractorLogPartOfDigests`. Each takes `{ projectId, settings, digest }[]` and `today`, and must return what the
  function of the same name without `OfDigests` returns for the same projects. Counts add; an ordered list is merged by
  walking the projects in order (first project that has a key gives its place and its label; the review-time discipline
  label is the last one seen, as the `Map` in `disciplinesOf` behaves today).
- `isUnfiltered(filter)`: true when no discipline, group, category, subcontractor, location and no date bound is set.

The existing row functions are NOT changed in 1.2.1: they stay the definition, the oracle of the tests, and the path of
single-project KPIs and of month close. Both paths live in `packages/domain`; folding the row functions into
`...OfDigests([digestOf(...)])` so that one implementation remains is the follow-up after the release (see Risks R1).

### 2. Stored for the unfiltered case, computed project by project otherwise
- **No dimension filter and no date range** (the dashboard as it opens, with or without a choice of projects): the digest
  of each log is **stored** and read. A portfolio request reads about 100 small JSON values and merges them.
- **Any filter:** the digest of each project is **computed on the spot, one project at a time**: load that project's log
  (through the log cache, as today), `digestOf(rows, options)`, drop the rows, next project; then the same merge. The
  answer is exact by construction (same function, same merge). Memory is one log plus the cache instead of all of them; CPU
  is today's. The routes keep their gate.

Grouping the stored tally by filter dimensions was rejected: it explodes with the combinations, cannot serve a date range,
and would need the ordering rules a second time in SQL. Narrowing the filtered path in SQL through `register_rows` (load
only the Refs that match) is a later optimisation; it is not needed for the memory bound.

### 3. One indexer pass, one stamp, one table (ADR-0029)
- Storage: two columns on `register_logs`: `kpi_digest jsonb NULL` and `digest_revision int NOT NULL DEFAULT 0`. They are part of
  migration `20261225100000_register_index`.
  The table's RLS policy and grants already cover them.
- Written by `RegisterIndexer.rebuild` in the same pass and transaction as the register index: from the views it already
  holds, the active rows (not removed, not retired; `view.effective.row`, in row order) and the project's settings go to
  `digestOf(..., { today, filter: { logTypes: [logType] } })`. These are the rows `effectiveRowsOf` builds in `reporting`.
  The digest is evaluated by the domain itself, so `submittals` adds no KPI logic: it stores an opaque value.
- Freshness: the ADR-0029 stamp (log version, settings hash, business day, rules revision) plus `digest_revision` =
  `KPI_DIGEST_REVISION` (a constant next to `digestOf`) and `kpi_digest IS NOT NULL`. So the same three mechanisms keep it:
  every writing transaction, the worker's scan job (day change, settings, first fill, new revision), and the guard before a
  read with its 8 second budget and `503 SERVICE_BUSY` (all four endpoints already list it in the contract).
- Today: `tally.lateVsPlan` and legacy calculated overdue change with the day; `business_day` in the stamp covers them.
  `months` is stored for all months, so it does not change at midnight and the window is cut with `today` when read.
- A project without rows in the log has no `log_versions` and no stored digest: `digestOf` of no rows, computed on the spot.
- Module boundary: `submittals` exposes one more method on `SubmittalReports` (its `index.ts` already exports the class):
  `kpiDigests(projectIds, logType): Promise<ReadonlyMap<string, KpiDigest>>`; it runs the guard, then reads. `reporting`
  gets it through its own `SubmittalReader` port. No table is read across modules.

### 4. The use cases
`reporting/application/kpi-digest-source.ts`: `digestsFor(projects, filters)` returns the digests in project order: stored
when `isUnfiltered`, else computed one project at a time. `GetPortfolioKpis` builds the `KpiSummary` from them
(`scope`, `byProject` from each project's `tally`, `fileLastSavedAt` from the files as today). `SubcontractorScope` returns
digests instead of rows; directory, profile and logs call the `...OfDigests` functions (logs: three log types, three small
reads). `GetProjectKpis`, month close and the snapshots are unchanged. No contract changes.

## Proof that results are identical
1. **Domain property test** (`packages/domain/src/kpi/digest.test.ts`): for the fixtures of `docs/data/fixtures` and for
   generated portfolios (1 to 5 projects with different settings, review days, targets, Lists order, merged
   subcontractors, spellings that differ by case and legal form, blank values, legacy rows, TR rows, duplicates, dates
   inside and outside the 12 months) and a set of filters incl. none: every `...OfDigests` result `toEqual` the row
   function's result. Also: `JSON.parse(JSON.stringify(digest))` gives the same results (what the table stores).
2. **Endpoint equivalence** (integration, real Postgres): today's use cases kept as a test helper
   (`test/support/reference-kpis.ts`); `/portfolio/kpis` and the three subcontractor endpoints answer the same JSON through
   both paths, unfiltered and for each filter alone, again after a day change, a settings change (review days, target, a
   subcontractor merge, Lists), a correction and a second sync, and as a member of one project (RLS).
3. **Stored = computed:** after every write use case the stored `kpi_digest` equals `digestOf` over a fresh load.
4. A golden test of `digestOf` fails with "bump KPI_DIGEST_REVISION" when the digest's content changes.

## Budgets (measured with ADR-0029 WP-D3, 100 projects x 5,000 rows)
Unfiltered `/portfolio/kpis` and subcontractor directory: 300 ms, under 30 MB of API memory; a digest: under 150 KB;
the indexer pass per 5,000-row log: at most 0.2 s more than ADR-0029 alone. Filtered: no slower than today, memory of one
log at a time.

**Measured 18 Dec 2026** (the lead's run, after `digestOfEvaluated` and the sort-key memo of the indexer): unfiltered
`/portfolio/kpis` 119 ms and the subcontractor directory 104 ms (budget 300 ms: met); a stored digest about 35 KB (budget
150 KB: met); the digest alone per 5,000-row log median 33 ms, at most 120 ms (budget 200 ms: met; before the change
median 95 ms, at most 380 ms). The whole index build per log: median 742 ms, at most 3,026 ms (before 1,326 / 5,687); the
full rebuild of every log, as on the day change: 180 s (before 281 s; budget 300 s). API memory and the filtered path were
not reported in this run.

## Options considered
1. **Digest per log, stored when unfiltered, computed per project when filtered (chosen).**
2. **Merge stored `KpiSummary` results with `mergeKpiSummaries`.** Not the same labels and order as the live path; no
   subcontractor performance, no review times. Rejected.
3. **SQL `GROUP BY` over `register_rows`** (as `kpi_latest_counts`). Loses first-seen order; needs every filter combination;
   the ordering and labelling rules would exist in SQL. Rejected.
4. **Narrow per-row facts loaded per request.** Still every row per request. Rejected.
5. **Rewrite the row functions as digest functions now.** One implementation, but it changes single-project KPIs and the
   frozen month-end path a week before release. Deferred.

## Consequences
- The dashboard of "All projects" and the subcontractor pages no longer load the portfolio's rows when no filter is set.
- With a filter they still evaluate every visible log, one at a time: bounded memory, today's time. Stated, not hidden.
- `kpi_latest_counts` and `refresh_log_kpis` stay for the project list; they can later be read from the digest.
- Two KPI paths in `packages/domain` in 1.2.1, accepted by the lead on one condition: the property test (proof 1) is
  part of the normal unit suite of `packages/domain` and so runs on every build.
- **Follow-up after the release (recorded, not optional):** the row functions (`computePortfolioKpis`,
  `computeSubcontractorKpis`, `computeMonthlyProgress`, `computeReviewTimes`, `subcontractorDirectory`,
  `computeSubcontractorProfile`, `subcontractorLogPart`) are rebuilt on the digest (`...OfDigests([digestOf(...)])`), so one
  implementation remains; the fixtures of `docs/data/fixtures` and the snapshot tests are the proof for that change.
- **Known limits of 1.2.1 (review of K3 and K4, 18 Dec 2026):**
  - The rule "live rows of a log" (not removed, not retired, corrections applied, row order) is written twice:
    `kpiDigestOfLog` in `submittals` (stored digest) and `effectiveRowsOf` in `reporting` (computed digest). WP-K5 proves
    on real Postgres that they agree (a removed row, a retired legacy row and a correction in one log). The follow-up
    above should leave one copy, read by `reporting` through the public API of `submittals`.
  - `digestOfEvaluated(evaluated, filter)` (added 18 Dec 2026 after the measurement: about 60% of `digestOf` was the
    evaluation, which the indexer has already done). `digestOf` delegates to it, so there is still one digest rule. The
    caller must pass `evaluateRows` over exactly the digest's rows (not removed, not retired, corrections applied):
    revision states depend on which rows are evaluated together. The indexer test and the Postgres equivalence suite
    guard that.
  - `reporting` and the register guard each read the business day from the clock. A request that crosses midnight can
    pair digests of the new day with the report date of the old one; the next request is right. Accepted.
  - `GetSubcontractorLogs` loads its scope once per log type (the active projects and the file stamps three times; the
    stamps are not used on that page). Follow-up after the release, no effect on the figures.

## Risks
- **R1 Two implementations in the domain.** A rule changed in one and not the other gives different figures with and
  without a filter. Guard: the property test runs both on every build; follow-up removes the second one.
- **R2 Fidelity of order and labels** (first spelling, ties, last-seen discipline label). The reason for proof 1.
- **R3 Size of the domain work**: about 500 lines of new domain code and its tests; the largest package here.
- **R4 Filtered requests stay CPU-heavy.** A date range is a common filter. Next step if measured too slow: section 2.
- **R5 Sequence.** Depends on ADR-0029 B2 and B3 (indexer, guard); K4 followed the other open changes in `reporting`
  (`ports.ts`, `load-project.ts`, `submittal-reader.adapter.ts`).

## Work packages
Order: K1 and K2 are done -> K3 after ADR-0029 B3 -> K4 -> K5.
ADR-0029's optional B6 and B7 come after K5.

- **WP-K1 Domain** (architect; DONE 18 Dec 2026). New files only: `packages/domain/src/kpi/digest.ts` (types,
  `KPI_DIGEST_REVISION`, `isUnfiltered`, merging), `digest-build.ts` (`digestOf`), `digest-summary.ts` (summary, monthly
  progress, subcontractor table), `review-times.ts` (review times; was `digest-reviews.ts`), `digest-subcontractors.ts` (directory, profile, log
  part, performance), `digest.test.ts` with its snapshot (the golden test) and the generator
  `src/__tests__/portfolio.generator.ts`; export lines in `packages/domain/src/index.ts` (also `tilesOf`, for the tiles of
  each project). No existing function changed. The property test compares 30 generated portfolios x 12 filters and is in
  the normal unit suite.
- **WP-K2 Migration** (database engineer; DONE 18 Dec 2026, with the lead's agreement folded into ADR-0029's migration
  `20261225100000_register_index`, which was not applied anywhere yet: no separate migration). `register_logs` has
  `kpi_digest JSONB NULL` and `digest_revision INTEGER NOT NULL DEFAULT 0`; `schema.prisma` likewise.
  `database/queries/register-index.queries.ts`: `upsertRegisterLog` writes both (no digest = SQL NULL),
  `registerStampsOf` returns `digestRevision` and `hasKpiDigest` without reading the JSON, new
  `kpiDigestsOf(db, projectIds, logType)` in the order of `projectIds`. Test in `test/dbtests/register-index.int.test.ts`.
- **WP-K3 Writer and reader in submittals** (backend engineer): `application/register-indexer.ts` (build and store the
  digest), `application/register-freshness.ts` (stamp incl. `digest_revision`), `application/register-index.port.ts`,
  `infrastructure/pg-register-index.store.ts`, `application/portfolio-queries.ts` (`SubmittalReports.kpiDigests`).
  Tests: proof 3, freshness. BUILT and reviewed 18 Dec 2026 (also new `application/kpi-digests.ts`); integration suites green 21 Dec 2026.
- **WP-K4 Reporting** (backend engineer): `reporting/application/ports.ts` (`SubmittalReader.loadKpiDigests`),
  `infrastructure/submittal-reader.adapter.ts`, new `application/kpi-digest-source.ts`, `application/get-kpis.ts`
  (`GetPortfolioKpis`), `application/kpi-summary.ts` (portfolio summary from digests; `buildKpiSummary` stays for one
  project), `application/subcontractors.ts`, `application/reporting.fixture.ts`.
  BUILT and reviewed 18 Dec 2026; integration suites green 21 Dec 2026.
- **WP-K5 Proof and measurement** (backend engineer; the lead schedules the run): `test/support/reference-kpis.ts`, the
  endpoint equivalence suite, the budgets.
- **API engineer:** nothing. **Architect:** review K1 to K4; `docs/02-architecture.md` when accepted.

## Amendment A1 (2026-12-21): the other portfolio reads, one project at a time
- **`GET /portfolio/updates`** no longer loads the rows of every visible project at once. `RowViewLoader.eachProject`
  reads the settings and log versions of all projects in one batched read, then loads, counts and drops one project's
  logs at a time; memory is bounded by the largest project. It is not read from the digest: it counts what changed in a
  period, which the digest does not hold. The heavy-route gate still bounds it.
- **`GET /portfolio/snapshots/{month}`** reads the newest snapshot of every project in two statements
  (`SnapshotStore.newestOfMonth`), not one query per project.
- **Sync writes** of changed rows and the overrides of reconciled rows are set-based: one statement per 500 rows
  (`src/database/queries/sync-rows.queries.ts`).
- Verify on the 100-project data set with the other budgets (WP-K5): API memory during `GET /portfolio/updates` stays
  within the per-project bound, and its answer equals the previous implementation's.

## Amendment A2 (2026-12-22): the project list still reads the KPI counts table; why, and the planned way
"`kpi_latest_counts` and `refresh_log_kpis` stay for the project list; they can later be read from the digest"
(Consequences) was looked at on 22 Dec 2026 and NOT done in this release. No code changed. What was found:
- **Module cycle.** The guarded reader of the digest is `SubmittalReports.kpiDigests` (`submittals`). The project list
  is built in `projects`, and `submittals` imports `projects` (`apps/api/arch-rules.cjs`: `projects` may import only
  `files` and `identity`). So `projects` cannot call it; it could only read `register_logs.kpi_digest` directly, which
  is a read without the freshness guard of section 3.
- **Two rules for one figure today.** The list's overdue count is SQL: `overdue_days > 0` on any latest row
  (`refresh_log_kpis`, read through `v_kpi_latest`). The dashboard's is the domain rule (`addRow` in
  `packages/domain/src/kpi/tally.ts`: overdue only among the rows with the consultant; retired legacy rows never
  count). The list and the dashboard can therefore show different overdue counts for the same project. Known, and the
  reason the counts table must go.
- **Options.**
  1. `projects` reads the stored digest directly (a listed cross-module read of `register_logs` in place of the one
     of `v_kpi_latest`), only the five integers the list shows, whatever the `digest_revision`. One source, but no
     guard: a log with rows and no stored digest (first fill, a restore) shows zeros until the worker's scan, a bump of
     `KPI_DIGEST_REVISION` leaves old digests until the scan, and day or settings changes lag until then.
  2. As 1, falling back to `v_kpi_latest` for a log without a usable digest. Keeps both sources alive.
  3. Assemble the project list above both modules (a read model exposed by `reporting` or `submittals`, as ADR-0032
     "Later" already plans), so its counts come from `SubmittalReports.kpiDigests` behind the freshness guard.
- **Decision (lead, 22 Dec 2026): option 3, in a later release.** Options 1 and 2 were refused for this release: zeros
  after a revision bump until the scan, and the overdue figures of the list would change on release day.
- **Follow-up `project_list_from_kpi_digest` (expand, one release):** build option 3; prove with an integration test that
  the project-list figures equal the dashboard's tiles for every seeded project (total, approved, under review, revise
  or rejected, overdue), also for a member of one project; the writers keep calling `refresh_log_kpis` in that release,
  so a rollback still finds fresh counts.
- **Follow-up `drop_kpi_latest_counts` (contract, the release after that, never the same one):** remove the calls of
  `refreshLogKpis` (`read-model-refresher.ts`, `reclassify.ts`, the port and repository method) and
  `kpiLatestCountsOfProjects`; a migration drops `v_kpi_latest`, `refresh_log_kpis(uuid, "LogType")`,
  `refresh_kpi_views()` (or reduces it to nothing a script still calls) and `kpi_latest_counts`, and takes them out of
  `app_grant_runtime_privileges`; update `table-ownership.ts`, the row-level security tests that name `v_kpi_latest`,
  ADR-0020 A1.7 and `docs/data/database.md`.
