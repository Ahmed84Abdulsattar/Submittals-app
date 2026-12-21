# ADR-0029: The register is paged in SQL over a stored register index
- Status: Accepted (18 Dec 2026)
- Date: 2026-12-18
- Deciders: architect (author); lead; database engineer (migration, SQL, RLS); backend engineer (writer, queries, use cases)
- Builds on ADR-0009 (read model on the row), ADR-0012 (corrections), ADR-0019 (RLS), ADR-0020 + A1 (log versions, cache)

## Context
`GET /portfolio/submittals`, `GET /portfolio/filter-options` and `GET /portfolio/exports/submittals` load and evaluate every
row of every visible project to answer 50 rows (`RowViewLoader.forProjects` -> `EvaluatedLogs.of`, which holds all evaluated
logs of the request at once, cached or not). ADR-0020 measured 40 projects = 89k rows; the target is 100 projects x 5,000
rows = 220k to 500k rows. The log cache holds 120,000 rows, so beyond that every request evaluates again and two requests
together can pass the 2 GiB container. ADR-0020 named this as later work ("paging the project register in SQL needs its own
note, because filters on derived values must still match packages/domain"). This is that note.

Forces:
- Rules live in `packages/domain` only (architecture rules 5 and 6: business rules and KPIs only in `packages/domain`). SQL may compare stored values; it may not derive them.
- Results must not change: same rows, same order with the same tie-breaks, same totals, same filter options.
- Several evaluated values depend on the report date (see "Values that depend on today").
- Row-level security (ADR-0019); a sync of a 5,000-row log must stay fast; deployment stays portable (ADR-0002).

## Decision
### 1. A register index: the filter and sort keys of every row, written by the application
Two new tables, written only by `submittals` use cases from outputs of `packages/domain`:

`register_rows`: one row per `submittal_rows` row (live, retired and removed), holding ONLY what the register filters and
sorts by. It does not hold the presented row.

| Column | Type | Value (the domain function that produces it) |
|---|---|---|
| `id` | uuid PK, FK `submittal_rows(id)` ON DELETE CASCADE | the row |
| `project_id` | uuid, FK `projects(id)` ON DELETE CASCADE | for the policy and the scope |
| `log_type` | "LogType" | effective log type |
| `removed`, `retired` | boolean | `stored.removedAt !== null`, `stored.data.retired` |
| `revision_state` | "RevisionState" | `ev.revisionState` |
| `status` | text null | `ev.status` (filter: exact) |
| `submittal_ref_sort`, `ref_key`, `rev` | text null, text, int | `sortKeyOf(ref)` (Text order below; null only for an empty Ref., which nothing forbids, so a NOT NULL here could fail a whole rebuild), `refKeyOf(ref)`, Rev. |
| `discipline_sort`, `category_sort`, `group_sort`, `subcontractor_sort`, `status_sort` | text null | `sortKeyOf(sortValue(view, field))` (`group_sort` is null unless MS) |
| `discipline_key`, `category_key`, `group_key` | text | `listKey(ev.classification.*)` |
| `subcontractor_keys` | text[] | `ev.subcontractor.keys` |
| `location1_key` .. `location3_key` | text null | `locationKey(value)`; NULL when `!hasLocations(logType)` |
| `range_date` | date null | D5: Date Submitted, else Planned Submission Date (new `rangeDateOf`, see WP-B1) |
| `planned_submission_date`, `date_submitted`, `date_returned`, `due_date` | date null | effective dates, `ev.dueDate` |
| `days_under_review`, `submission_delay_days` | int null | `ev.daysUnderReview`, `ev.submissionDelay` |
| `overdue_days` | int | `ev.overdueDays` (sort) |
| `overdue_age_days` | int null | `ev.overdueDays` when `matchesFlags(ev, { overdue: true })`, else NULL |
| `late_vs_plan`, `rejected_twice` | boolean | `matchesFlags(ev, { lateVsPlan: true })`, `matchesFlags(ev, { rejectedTwice: true })` |
| `look_ahead` | text[] | the windows `w` with `matchesFlags(ev, { lookAhead: w })` |
| `search_values` | text[] | the six fields of `matchesText`, each `toLowerCase()`d in TypeScript, nulls left out |
| `content_hash` | text | hash of all of the above (to write only what changed) |

`register_logs`: one row per project + log type: the stamp the index was built for and the filter option values.

| Column | Type | Value |
|---|---|---|
| `project_id`, `log_type` | PK, FK `projects(id)` ON DELETE CASCADE | the log |
| `log_version` | bigint | `log_versions.version` read at the end of the build |
| `settings_hash` | text | hash of the project's `ProjectSettings` (the function `evaluated-logs.ts` uses today, extracted) |
| `business_day` | date | `clock.today()` the rows were evaluated for |
| `rules_revision` | int | `REGISTER_INDEX_REVISION`, a constant next to `registerIndexOf` |
| `filter_values` | jsonb | per option list, the distinct trimmed values of the live rows in first-seen order (section 5) |
| `row_count`, `rebuilt_at` | int, timestamptz | for operations |

One pure function `registerIndexOf(view: RowView): RegisterIndexRow` in `submittals/domain/register-index.ts` builds a row,
only by calling the functions the in-memory register already uses. No value is computed in SQL.

Indexes: the primary keys and `register_rows (project_id, log_type, ref_key)`. Nothing else until measured (WP-D3): every
index is a write per row on a sync, and ADR-0020 A1 removed 18 unused ones for that reason. Sort columns are not indexed, so
the daily refresh is a heap-only update.

### 2. Freshness: the index answers only when its stamp is exact
A log's index is **fresh** when `register_logs` has `log_version` = the log's current `log_versions.version`,
`settings_hash` = the hash of the settings read for this request, `business_day` = `clock.today()` and `rules_revision` =
the constant. A log with no `log_versions` row has no rows and is fresh. This is the stamp of ADR-0020 A1, stored.

Three things keep it fresh; only the third is needed for correctness, the first two keep it fast:
1. **In the writing transaction.** `ReadModelRefresher` (already called by every sync, correction create / decide, purge,
   legacy retire and restore) ends with `RegisterIndexer.rebuild(projectId, logType)`; `ReclassifyLog` calls it too. Whole
   log each time, also after a correction: the filter values and the revision states need the whole log, and one function is
   simpler than two. The build reads `log_versions.version` AFTER its last write to `submittal_rows` / `corrections` (the
   bump triggers have fired by then) and stores it. Writes to `register_rows` bump nothing.
2. **A scan job in the worker**, `submittals.register-index-scan`, every 10 minutes and once at start-up: finds stale logs
   (one statement plus the settings) and sends one `submittals.register-index-log` job per stale log (key
   `<projectId>:<logType>`, one active). It covers the day change, settings changes (Lists, review days, subcontractor
   merges, locations: none of them touches `submittal_rows`), a new `rules_revision` after a deploy, and the first fill.
3. **A guard before every read** (`RegisterFreshness.ensure(projects, logType)`): reads the stamps of the asked logs in one
   statement, rebuilds the stale ones (each in its own transaction under the log lock with `acquireWithin`; after the lock
   it checks again, another request or the sync may have done it), then lets the query run. Budget: 8 seconds per request.
   When stale logs remain after the budget it sends the scan job and throws a typed `RegisterIndexBusyError`, mapped to the
   existing `503 SERVICE_BUSY` + `Retry-After`. One project is at most 3 logs and always fits; the budget only matters for
   "All projects" in the minutes after midnight or after a shared Lists change.

A missed write path or a wrong order of statements therefore costs one rebuild on the next read, never a wrong answer.
A test asserts that after each write use case the log is fresh without the guard having to work.

`rebuild`: take the log lock; `loader.fresh(projectId, logType)` (as today, never the cache); `registerIndexOf` per view;
read `(id, content_hash)` of the log; upsert the rows whose hash differs in batches of 1,000 (one statement each), delete
ids that are gone (the cascade removes purged rows already); compute `filter_values`; read the version; upsert
`register_logs`. `ReadModelRefresher.forProject` passes the views it already loaded, so a sync reads its rows once.

### 3. Values that depend on today
`days_under_review` (open reviews), `submission_delay_days` and `late_vs_plan` (not submitted, planned date passed),
`look_ahead`, and for legacy rows `overdue_days` / `overdue_age_days` (`overdueSource = CALCULATED`) change with the report
date. They are stored for one business day; `business_day` is part of the stamp, so at the day change of
`BUSINESS_TIME_ZONE` every log is stale and is evaluated again (job, or guard). Only rows whose hash changed are written:
rows with the consultant and late not-submitted rows. `look_ahead` is stored as the windows that match (not as "days from
today") so most rows do not change from one day to the next. Status, revision state, due date, Overdue Days of unified rows
(read from Excel) and every classification do not depend on the day.

### 4. The query: filter, sort, count and page in SQL
`registerQueryOf(criteria, sort)` (pure, `submittals/domain/register-query.ts`) turns the contract filters into plain
parameters with the SAME key functions the predicate uses; the SQL only compares. Mapping of `registerPredicate`:

| Filter | Parameter built in TypeScript | SQL condition |
|---|---|---|
| scope | visible ids narrowed by `projectIds` (as today) | `project_id = ANY($ids) AND log_type = $t` |
| `includeRemoved` / `includeRetired` | booleans | `(NOT removed OR $r) AND (NOT retired OR $h)` |
| `revisionState` | list, default `['L']` | `revision_state = ANY($)` |
| `status` | list as sent | `status = ANY($)` |
| `discipline`, `group`, `category` | `listKey` of each value | `discipline_key = ANY($)` etc. |
| `subcontractor` | `subcontractorKey` of each value | `subcontractor_keys && $` |
| `location1..3` | `listKey` of each value | `location1_key = ANY($)` etc. (NULL never matches, so MS rows drop out) |
| `from` / `to` | ISO dates | `range_date >= $from` / `range_date <= $to` (NULL never matches) |
| `overdue`, `overdueMin`, `overdueMax` | new `overdueAgeOf(flags)`: `{ from: min ?? 1, to: max ?? null }` or null | `overdue_age_days >= $from AND ($to IS NULL OR overdue_age_days <= $to)` |
| `lateVsPlan`, `rejectedTwice` | booleans | `late_vs_plan`, `rejected_twice` |
| `lookAhead` | the window | `$w = ANY(look_ahead)` |
| `q` | `q.trim().toLowerCase()`; empty = no filter | `EXISTS (SELECT 1 FROM unnest(search_values) v WHERE strpos(v, $q) > 0)` |

An empty list is no filter, as in `inList`. `strpos`, not `LIKE`: nothing to escape, and the lower-casing is JavaScript's on
both sides, as today. `matchesFlags` and `matchesDateRange` are refactored to use `overdueAgeOf` and `rangeDateOf`, so each
rule keeps one definition.

Sort (`sortViews`): `ORDER BY <column of the field> <dir> NULLS LAST, submittal_ref_sort ASC NULLS LAST, rev, id`. Empty
values last in both directions, also in the Ref. tie-break, and the three tie-breaks always ascending, as `compareValues`
does. Columns: `submittalRef`
`submittal_ref_sort`, `rev` `rev`, `logType` `log_type::text`, `discipline` `discipline_sort`, `category` `category_sort`,
`group` `group_sort`, `subcontractor` `subcontractor_sort`, `status` `status_sort`, the four dates, `daysUnderReview`
`days_under_review`, `overdueDays` `overdue_days`, `submissionDelayDays` `submission_delay_days`. The column and direction
come from a fixed map in code, never from the request text.

**Text order (R1, decided 18 Dec 2026: sort keys, no collation).** The first design ordered text in SQL with an ICU
collation to match `localeCompare`. The database engineer measured it and it cannot be made exact:
- The embedded PostgreSQL 16.15 of the tests ships ICU 67 (collation version 153.14); `postgres:16-alpine` uses Alpine's
  libicu, another version; Azure Flexible Server has ICU, version not checked. Node 24.14 bundles ICU 78.2 (CLDR 48,
  Unicode 17), also in `node:24-alpine`.
- 3,000 random strings plus edge cases and 1,261 characters (Latin, punctuation, currency, letterlike, Arabic) in 3.2
  million pairs: 17,272 pairs order differently between `ORDER BY ... COLLATE` (ICU `en`, not deterministic) and
  `localeCompare(..., 'en')`. Causes: CLDR 48 treats the typographic quotes as variants of `'` and `"`, ICU 67 gives them
  their own place ("O'Brien" against "O’Briem": -1 in PostgreSQL, +1 in Node); a few Arabic and currency characters;
  characters added since Unicode 14. ASCII, accents, case, digits and the base Arabic letters agree. Any ICU upgrade on
  either side would move the order again.

So the order is a rule of `packages/domain` (`rules/sort-key.ts`), not of a library:
- `sortKeyOf(text)` gives the sort key of a text, in up to four parts separated by U+0001 and compared one after the
  other, as a collation does: (1) letters and digits, lower-case, accents removed (NFKD), typographic quotes and dashes as
  the plain ones, space and the ASCII punctuation marks below the digits in the order ICU gives them (code points U+0002
  to U+0022); (2) the accents, without one before with one; (3) the case, lower before upper; (4) the text itself, only
  when it is not plain ASCII. Two different texts never share a key. Null and the empty text have no key (null: they go
  last). Control characters count as a space and half a surrogate pair as U+FFFD, so a key never holds U+0000 and is
  stored as it is.
- Keys are compared by code point: `COLLATE "C"` in SQL (written explicitly: the database default is `C` on the embedded
  server and `en_US.utf8` in the Docker image; over UTF-8, byte order is code point order) and `compareSortKeys` in
  `sortViews` (not `<`, which compares UTF-16 units). No collation is created by the migration.
- `sortViews` compares the same keys, also for the Ref. tie-break; the `id` tie-break is the code point order of the
  lower-case uuid text, which is PostgreSQL's uuid order. Dates sort as dates (equal to their ISO text order); `logType`
  as its text.
- What changes for users: for ASCII text nothing: the order is exactly the one `localeCompare('en')` gave, case included
  ("r-1" before "R-1"); a unit test compares 20,000 random ASCII pairs, half of them differing in case only. Outside
  ASCII the order is letters, then accents, then case, then code point, which is close to but not the Unicode collation
  order (accepted by the lead). Every place that uses `sortViews` gets this order at once: both register paths, the
  exports and the rows of a month closed from now on (frozen months keep theirs).
- Filter option values are still sorted with `localeCompare('en')`: they are sorted in code on both paths, never in SQL.

One statement returns the total and the ids of the page, so both are of one snapshot and a page past the end still has its
total: `WITH m AS (<filtered ids and sort keys>) SELECT (SELECT count(*) FROM m) AS total, p.id FROM (SELECT 1) one LEFT
JOIN LATERAL (SELECT id FROM m ORDER BY ... OFFSET $skip LIMIT $take) p ON true`.

**Presenting the page stays in the domain.** For the ids of the page: load every row that shares project, log type and
`ref_key` with one of them (the whole Ref., all lifecycle states: at most a few hundred rows), their corrections in effect
and the settings of their projects; `viewRows` per project; `presentSubmittal` with `revisionCounter` over those rows; in
the order of the ids. Revision state, rejections and the revision count are per Ref., so whole Refs give exactly what the
whole log gives. A row that disappeared between the two statements is left out (as `own === undefined` is today).

### 5. Filter options
`filterOptionsOf` keeps the first spelling per key in row order. `filter-options.ts` is split into `optionValuesOf(views)`
(per list, the distinct trimmed values of the live rows in first-seen order; stored as `register_logs.filter_values`) and
`mergeOptionValues(lists)` (today's `unique` + sort + the "(none)" rule). `filterOptionsOf(views)` becomes
`mergeOptionValues([optionValuesOf(views)])`, so there is still one definition. The endpoints read the `filter_values` of
the asked logs (100 small rows for the portfolio), in the order of the visible ids, and merge. Same answer as today because
`unique` only depends on the order in which distinct values first appear.

### 6. Excel export
`ExportPortfolioRegister` and `ExportRegister`: guard, then ONE statement for all matching ids in order (ids only), then
chunks of 500 ids through the same presenter, each chunk turned into sheet rows at once and the views dropped. The export
no longer holds the rows of every visible project. What remains in memory is the workbook itself (SheetJS builds it whole).
That bound is decided under "Decisions of the lead", Q1. The export gate (one at a time) stays.

> **Note (18 Dec 2026, ADR-0031):** the portfolio export no longer exists. `GET /portfolio/exports/submittals` (and the
> corrections one) were removed, together with `ExportPortfolioRegister` and `portfolioRegisterSheets`; every export is one
> project (`ExportRegister`, section 7) by whole months. What this section says about the paged ids and the chunks of 500
> holds for the project export; the export gate (one at a time) now guards the two project exports (ADR-0031).

### 7. Single-project register
`GET /projects/{id}/submittals`, `/filter-options` and `/exports/submittals` use the same path (one project in the scope):
one code path, one place to prove. It was switched last (WP-B6, done 18 Dec 2026): `ListSubmittals`, `GetFilterOptions.execute`
and `ExportRegister` run on `RegisterPages` and the index, and the equivalence suite compares all three per project with
the reference. These three endpoints can therefore answer 503 `SERVICE_BUSY` like the portfolio ones. The log cache (ADR-0020) stays for KPIs, reports
and month close. `registerPredicate`, `sortViews` and `filterOptionsOf` stay as the reference the tests compare against
(`kpiFilterOf` and `sortViews` are still used by reporting and `presentLatestRows`).

### 8. Security and grants (ADR-0019)
Both tables: `ENABLE` + `FORCE ROW LEVEL SECURITY`, policy `FOR ALL` with `app_is_privileged() OR project_id = ANY
(app_member_project_ids())` in `USING` and `WITH CHECK`, exactly as `log_versions`. `app_grant_runtime_privileges()` is
replaced to add `GRANT SELECT, INSERT, UPDATE, DELETE ON "register_rows", "register_logs" TO innovo_app` (the application
writes them: a sync as SYSTEM, a correction as the Technical Manager, the guard as the reader; the values do not depend on
who writes, because the `submittal_rows` / `corrections` policies filter by membership only, the invariant ADR-0020 already
tests). Every read also passes `project_id = ANY(visible ids)`; RLS is the second wall. `docs/ops/db-roles.sql` needs no
change (no new role). The RLS tests get both tables.

### 9. Migration and first fill
Migration `20261225100000_register_index` (hand-written, expand only): the two tables, FKs, index, RLS, grants. **No data backfill in SQL**: the values come from `packages/domain`, and writing them in SQL would be the second
implementation this ADR forbids. Empty tables mean every log is stale: the worker's start-up scan fills them (about 300
logs, minutes), and the guard covers any request that arrives first. For a planned go-live the runbook runs
`submittals register-index rebuild` (new CLI command of the api image, as SYSTEM) after `migrate`, so no user waits.
Old code ignores the new tables; `search_text` on `submittal_rows` stays unused and is dropped later as planned.

## Proof that results are identical
1. **Equivalence suite** (integration, real Postgres, `apps/api/test/register/register-equivalence.int.test.ts`): today's
   in-memory use cases are kept as a test helper (`test/support/reference-register.ts`: loader + `registerPredicate` +
   `sortViews` + `slicePage` + `presentSubmittal` + `filterOptionsOf`). Over one seeded data set both paths must answer
   `toEqual` for: every filter alone and in pairs, every sort field in both directions, page sizes 1 / 7 / 50 / 200, a page
   past the end, the four retired / removed combinations, filter options, and the export's sheet rows; plus 300 random
   queries from a seeded generator. Data: 3 projects x SD / MS / AB, duplicate Ref.+Rev., Refs that differ in case and
   spaces, TR rows, retired legacy rows with calculated overdue, removed rows, corrections in effect and in conflict,
   merged subcontractors, blank and unknown values, non-ASCII text, punctuation and digits in sorted text, dates on each
   side of today and of the 14 / 28 day windows.
2. The same suite again after: the clock moves one day; review days change; a subcontractor merge; a Lists change; a
   correction; a second sync. And as a member of one project (RLS).
3. `registerIndexOf` golden test (unit): a fixed set of views to their index rows; a change fails with "bump
   REGISTER_INDEX_REVISION".
4. Freshness tests: stale by version / settings / day / revision; fresh after every write use case; the race (a write
   between guard and query) answers the newer, consistent state.

## Budgets (measured in WP-D3 on 100 projects x 5,000 rows; the lead schedules the run)
Portfolio page 1, default order: 300 ms in the database; with `q`, another filter or another sort field: 800 ms (these read
the rows of the scope once; set 21 Dec 2026 after WP-D3); filter options: 50 ms; API memory for two
concurrent portfolio pages: under 50 MB more; first sync of a 5,000-row log: at most 0.5 s more; a sync that changes
nothing: at most 0.1 s more; a correction: at most 0.5 s more; all logs after a day change: under 5 minutes in the worker.
**Measured 21 Dec 2026** (WP-D3, 101 projects, 1.5 M rows, this laptop, database time, median of 7): page 1 default order
137 ms; page 100 204 ms; status + one discipline 323 ms; sorted by subcontractor 468 ms; `q` word 542 ms; `q` one Ref.
535 ms; filter options 2 ms; every log rebuilt in 206 s; two concurrent pages 14 MB more. All budgets met (Amendment A2,
`fillfactor = 90`). The KPI digest figures are in ADR-0030.
If page 1 misses its budget: add the partial index `(log_type, submittal_ref_sort COLLATE "C", rev, id) WHERE
revision_state = 'L' AND NOT removed AND NOT retired`.

## Options considered
1. **Stored index + SQL paging (chosen).** Memory per request is the page; rules stay in the domain; cost moves to writes.
2. **Bigger cache / more memory.** No change of shape: still every row per request beyond the cap. Rejected.
3. **Store the whole presented row and answer from SQL alone.** Wider rows, more churn each day, and presentation rules
   (`presentSubmittal`) would be frozen in a table. Rejected: evaluating whole Refs for 50 rows is cheap and exact.
4. **Day-independent anchors + date arithmetic in SQL** (no daily refresh). The rules for days under review, late vs plan
   and look-ahead would exist twice. Rejected by architecture rules 5 and 6.
5. **Columns on `submittal_rows` instead of a table.** Every refresh would bump `log_versions` (its own stamp) and rewrite
   wide rows daily. Rejected.
6. **Backfill in the SQL migration.** A second implementation of the rules. Rejected (section 9).
7. **`pg_trgm` index for `q`.** Would need SQL lower-casing or a joined text with a separator, both able to differ from
   today. Not now; possible later behind the same equivalence suite.

## Consequences
- Portfolio register, options and export no longer scale with the rows of the portfolio in API memory.
- A sync, a correction and each day change write the index; the worker has a new recurring job.
- The first "All projects" request after midnight or after a shared Lists change may answer 503 once or twice while the
  worker catches up; single projects never do.
- `@HeavyRoute()` can come off `/portfolio/submittals` and `/portfolio/filter-options` once WP-B4 is measured.
- **Not solved here:** `GET /portfolio/kpis` (`get-kpis.ts`) and the subcontractor pages (`subcontractors.ts`) still load
  every row of one log type of every visible project through `loadProjectInputs` -> `loadProjectsRows`
  (`load-project.ts:35`). Only the project list reads `kpi_latest_counts`. They keep the gate and the cache; a per-log KPI
  tally written from the domain (ADR-0020 "KPI summary tables", condition 1) is the next ADR.
- Follow-up: the ADR-0009 columns on `submittal_rows` could later be read from `register_rows`.

## Risks
- **R1 Text order: closed** by the sort keys of section 4 (decided by the lead, 18 Dec 2026). What is left: the order
  outside ASCII is simpler than a Unicode collation; a refinement is a change of `sortKeyOf` plus a revision bump.
- **R2 Midnight.** About 300 logs are evaluated again each night. Measured in WP-D3; the guard's budget bounds a request.
- **R3 A reader writes.** The guard writes index rows in a GET, as the reader. Bounded by the policy and by the log lock.
- **R4 Two statements.** The page ids and the rows to present are read at READ COMMITTED; a sync in between can show a
  row's new values at its old position for one request.
- **R5 Deadline.** Three people, 2 to 3 days, the week before release. WP-B6 is optional for 1.2.1.

## Decisions of the lead (18 Dec 2026)
- **Q1 Export size: (c) now, (b) last.** For 1.2.1 the portfolio export stays behind the export gate, paged as in section 6.
  (Superseded 18 Dec 2026 by ADR-0031: the portfolio export was removed.)
  **WP-B7 is dropped (lead, 18 Dec 2026):** with ADR-0031 every export is one project, so the workbook is small and a
  streaming writer is not needed. `exceljs` `^4.4.0` did become a dependency of `packages/importer`, but only to write the
  styled exports whole (ADR-0031); the text below is kept as the record of the option.
  A streaming writer is the LAST work package (WP-B7), only if time allows before 28 Dec. It needs a new dependency:
  SheetJS CE (the `xlsx` package in `packages/importer`) writes a workbook whole and has no streaming .xlsx writer. The
  candidate is `exceljs` (its streaming `WorkbookWriter`; MIT, pure JavaScript, bundled, no network); its current version
  and API were not checked for this ADR, so WP-B7 starts with that check. It is Node-only, so it does not go into
  `packages/importer` (pure, also runs in a browser) but behind a port of `submittals` with the adapter in
  `infrastructure/`. Estimate: 1 to 1.5 days (writer, the same formula neutralising as `writeWorkbook`, a response without
  `Content-Length`, a test that the cells equal those of today's export).
- **Q2: yes.** `/portfolio/filter-options` lists `SERVICE_BUSY` in the contract (api-engineer, one line).

## Work packages
Order: D1 and B1 in parallel -> B2 -> B3 -> B4 -> B5 -> D3 -> B6. Each file stays under 300 lines, each function under 40.

**Database engineer**
- **WP-D1 Migration.** `apps/api/prisma/migrations/20261225100000_register_index/migration.sql`; models `RegisterRow`,
  `RegisterLog` in `apps/api/prisma/schema.prisma`. No collation (R1). Tests: `test/db/rls.int.test.ts`,
  `test/db/schema.int.test.ts`, `test/dbtests/integrity-catalog.int.test.ts` (FKs, cascade, policies, grants).
- **WP-D2 SQL.** `apps/api/src/database/queries/register-index.queries.ts` (stamps of logs, hashes of a log, batch upsert
  with `jsonb_to_recordset`, delete, upsert of `register_logs`, filter values of logs) and `register-read.queries.ts`
  (count + page ids, all ids in order, ids of the whole Refs of given ids); exported from `database/index.ts`. Fixed
  column map for the sort; parameters only.
- **WP-D3 Measurement** on a generated 100 x 5,000 data set: the budgets above with `EXPLAIN (ANALYZE, BUFFERS)`; the
  partial index only if needed.

**Backend engineer** (all under `apps/api/src/modules/submittals/` unless said)
- **WP-B1 Domain.** `packages/domain` (with the architect): export `rangeDateOf` (`evaluate/filter.ts`) and `overdueAgeOf`
  (`rules/register-flags.ts`), used by the existing functions. `domain/register-index.ts` (`registerIndexOf`, revision
  constant), `domain/register-query.ts` (`registerQueryOf`), `domain/filter-options.ts` (split), `domain/sort.ts` (export
  `sortValue`, compare by `sortKeyOf` / `compareSortKeys` of `packages/domain`), `domain/register.ts` (export the search fields). Unit tests incl. the golden test.
- **WP-B2 Writer.** `application/register-index.port.ts` (port `RegisterIndexStore`; `ports.ts` is at 240 lines),
  `application/register-indexer.ts`, `infrastructure/pg-register-index.store.ts`, the settings hash moved out of
  `evaluated-logs.ts` into a shared function, `read-model-refresher.ts` and `reclassify.ts` call the indexer.
- **WP-B3 Freshness + jobs.** `application/register-freshness.ts`, `application/register-index-jobs.registration.ts`,
  `RegisterIndexBusyError` in `domain/errors.ts` mapped in `http/submittals-error.interceptor.ts`; CLI command.
- **WP-B4 Portfolio reads.** `application/register-pages.ts` (page + present; new `RowRepository.loadByIds`,
  `CorrectionRepository.inEffectForRows`), `application/portfolio-queries.ts` (`ListPortfolioSubmittals`,
  `GetFilterOptions.acrossProjects`), `submittals.module.ts`. `index.ts` unchanged.
- **WP-B5 Export + proof.** `application/export-register.ts` (portfolio), `test/support/reference-register.ts`, the
  equivalence and freshness suites.
- **WP-B6 Single project** (last, optional for 1.2.1): `application/register-queries.ts` (`ListSubmittals`),
  `GetFilterOptions.execute`, `ExportRegister`.
- **WP-B7 Streaming export**: DROPPED 18 Dec 2026 (ADR-0031: exports are per project and small); see "Decisions of the lead" Q1.

**API engineer:** `SERVICE_BUSY` on `/portfolio/filter-options` (Q2). **Architect:** review of D1 / D2 and B1; `docs/02-architecture.md`
and the diagrams (new tables, new job) when this ADR is accepted.

## Amendment A1 (18 Dec 2026): how B2–B5 were built

Five points differ from the text above. The lead accepted them; where they disagree with sections 1–5, this amendment wins.

1. **Log lock.** The index write does not take the log lock itself when it runs from the refresher (`forProject`,
   reclassify): the caller already holds the lock in the same transaction and has purged or retired rows before the index
   is written. Only `RegisterIndexer.rebuild` (scan job, read guard, CLI) takes the lock. Rule for new callers: an index
   write is either inside a transaction that holds the log lock, or it goes through `rebuild`.
2. **A correction re-indexes its log.** `forRef` delegates to `forProject(projectId, logType)`. Rows whose content hash is
   unchanged are skipped, so the write stays small; the cost is one evaluation of the log, which the log cache usually
   already holds. Reason: one write path for the index (rows, `filter_values` and the stamp of the log are written
   together), instead of a second, partial one for a single Ref.
3. **Per-log job.** `submittals.register-index-log` uses the one-waiting-one-active policy per log, like the scan job: a
   second request while one runs is kept, further ones are dropped, because the waiting run reads the newest state anyway.
4. **`filter_values`** keeps the first spelling per key per log. The option values of the answer are still sorted with
   `localeCompare('en')` in code (section 5).
5. **Start-up scan.** The `submittals` module does not scan when it starts. The worker sends `RegisterIndexScanJob` once
   after "worker started" (`apps/api/src/worker.ts`). An API process without a worker relies on the read guard (section 2).

## Amendment A2 (18 Dec 2026): index and query shapes after the measurement (WP-D3)

Changes to sections 1 and 4 after measuring on 100 projects x 5,000 rows. None changes a result: every shape uses the
same `WHERE` and the same `ORDER BY`, and `register-read.int.test.ts` runs both shapes for every sort field in both
directions. All of it is in the migration `20261225100000_register_index` (not applied anywhere before) and in
`apps/api/src/database/queries/register-read.queries.ts`.

1. **One more index** (replaces "nothing else until measured" in section 1): `register_rows_live_latest_order_idx
   (log_type, submittal_ref_sort COLLATE "C", rev, id) INCLUDE (project_id) WHERE revision_state = 'L' AND NOT removed AND
   NOT retired`. It holds exactly the rows of the default register view in the default order, with the project beside
   them, so the row-level security policy and the project scope are answered from the index. Its columns do not change on
   the daily refresh. `register_rows` gets autovacuum scale factors of 0.05 so that pages stay all-visible and the count
   stays index-only.
2. **Two shapes of the page statement** (replaces the single CTE with `LATERAL` in section 4), both ONE statement and so
   one snapshot, a page past the end still has its total:
   - the latest live rows with nothing else asked: `SELECT (SELECT count(*) ...) AS total, ARRAY(SELECT id ... ORDER BY
     ... OFFSET LIMIT) AS ids`, two independent subqueries (the count from the index alone; in the default order the page
     stops after one page);
   - any other filter: `WITH m AS (<id, rev, Ref. key, the sort column of the matched rows>) SELECT (SELECT count(*) FROM
     m), ARRAY(SELECT id FROM m ORDER BY ... OFFSET LIMIT)`.
   Which shape runs is decided by counting the conditions of the filter, so a filter added later falls back to the second
   shape by itself.
3. **A list filter with one value is written as `=`**, not `= ANY`: PostgreSQL 16 cannot use an index's order under
   `= ANY`. Same rows.
4. **`q`** (replaces the row of the table in section 4): `strpos(array_to_string(search_values, chr(1)), $q) > 0`. A needle
   that does not contain U+0001 lies inside one value exactly when it lies inside the values joined by U+0001, so this is
   "some value contains `q`" without a subquery per row, and the scan can run in parallel workers. A needle that contains
   U+0001, and the empty one, keep the `EXISTS (... unnest ...)` form. No `pg_trgm`, no lower-casing in SQL; option 7 stays
   rejected.
5. **`register_rows.log_type` is TEXT, not the `LogType` enum** (changes the column type of section 1; same migration).
   Under row-level security PostgreSQL uses a condition of the query as an index condition only when its operator is
   LEAKPROOF. `=` on an enum is not, so `log_type = 'SD'` stayed a filter and every count read the index entries of all
   three log types; `=` on text (and on uuid) is. The values are kept to the enum's by `CHECK (log_type IN ('SD', 'MS',
   'AB'))` (`register_rows_log_type_check`, with an integrity probe), and the upsert still reads the value as the enum, so
   an unknown value fails. `register_logs` and `log_versions` keep the enum. A new log type therefore needs the enum
   value AND this check. Sorting by log type is `log_type COLLATE "C"`, the same text as before.
6. **Output names.** The statements returned `id::text AS id`, so `ORDER BY ... id` bound to the text output column: the
   same order, but no index could serve it. The outputs are now named `page_id` and `"rowId"`, and the Ref. tie-break is
   left out when the sort field is the Ref. itself. One project in the scope is written as `project_id = $1::uuid`
   (as point 3).
