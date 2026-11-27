# ADR-0015: As Built log type, one log type per view, subcontractor identity
- Status: Accepted
- Date: 2026-11-20
- Deciders: product owner (D40–D42, 20 Nov 2026), architect; API, database and data engineers informed

## Context
After the stakeholder demo the product owner decided (requirements D40–D42):
- **D41** As Built (AB) submittals are a third log, with their own file per project, built on **exactly the Shop Drawing
  template** (same columns, codes, L/S/X, review days I4/I5, Project Code C4, overdue read as written), sheet `AB Log`, own
  KPIs, register, progress and month-end snapshots. Unified files only (no old-format As-Built importer).
- **D40** Shop Drawings, Materials and As Built are **never combined**: every page has a log switch (default Shop Drawings);
  "Both logs" and every combined total disappear, including the portfolio dashboard and monthly progress.
- **D42** A subcontractor page shows all their records across projects for the selected log type, their KPIs per project and
  their history (per-project figures side by side + monthly progress). The same subcontractor across projects = the names are
  equal after normalising case, spaces and punctuation.

Until now `LogType = SD | MS`, rules branched on `logType === 'SD'`, query filters took a list of log types (combined totals
were possible) and subcontractors were keyed by trimmed lower-case name per selection.

## Options considered
1. **AB as a "flavour" of SD** (an `isAsBuilt` flag on SD rows). Pro: no enum change. Con: every SD query must exclude AB,
   easy to forget; identity `SD|ref|rev` would collide when the AB file reuses SD refs. Rejected.
2. **AB as a third `LogType`, rules keyed on the template family.** Pro: the log type stays the one partition key (identity,
   snapshots, sync, KPIs); SD-only rules ask "does this log use the SD template?" instead of "is it SD?". Con: enum migration
   and contract change. **Chosen.**
3. Keep multi-value `logType` filters and let the UI send one value. Con: combined totals stay possible through the API and
   the portfolio snapshot still sums across logs; violates D40 by accident. Rejected in favour of one log type per query.

## Decision
### A. Log types (domain, contracts, schema, importer)
- `LogType = 'SD' | 'MS' | 'AB'`, display order SD, MS, AB. Labels: Shop Drawings, Materials, As Built.
- `packages/domain` adds the **template family** `TemplateKind = 'SD' | 'MS'` and `templateKindOf(logType)` (AB → SD).
  Every rule that used to test `logType === 'SD'` (locations, category from the Category column, clear-copy reminder,
  correctable fields, `byLocation2`) tests the template family instead (`hasLocations`, `usesShopDrawingTemplate`). No
  other rule branches on the log type. Review days stay per project (I4 / I5); the AB file's I4 / I5 are read like SD's.
- Row identity, revision grouping (L/S/X) and snapshots already start with the log type: an AB ref never interacts with the
  SD row of the same ref.
- Schema: add `AB` to the Postgres `LogType` enum (`ALTER TYPE … ADD VALUE`, backward compatible, own migration). Every
  table keyed by log type (source files, sync state, month-end snapshots, corrections, legacy switch) accepts AB unchanged.
- Importer: a mapping profile `unified-ab` = the SD profile with sheet `AB Log`; the log type is detected from the data
  sheet name (`SD Log` / `MS Log` / `AB Log`). The legacy importer refuses AB (no legacy As-Built profile); `LEGACY_SWITCH`
  never applies to AB.
- Sync: the SharePoint adapter watches a third configured folder / file pattern per project for AB (configuration, not code).

### B. One log type per query (D40)
- Every KPI, register, export, progress, subcontractor and snapshot query takes **exactly one** `logType`
  (`z.enum(LOG_TYPES)`, single value, **default `SD`** when absent; several values = 400). Affected: `GET /projects/{id}/kpis`,
  `/projects/{id}/submittals`, `/projects/{id}/exports/submittals`, `/portfolio/kpis`, `/portfolio/submittals`,
  `/projects/{id}/snapshots/{month}…`, `/portfolio/snapshots/{month}`, the new subcontractor endpoints. Month close may
  still close several log types in one request (it writes one snapshot per log type).
- KPI responses drop `byLogType` (no cross-log comparison bar); the portfolio snapshot is the sum of the **selected log
  type's** project snapshots only. `combineSnapshots` callers pass snapshots of one log type.
- Location filters are valid for SD and AB; with `logType=MS` they are a 400.

### C. Subcontractor identity and drill-down (D42)
- **Key** = `subcontractorKey(name)` in `packages/domain`: Unicode NFKC, lower-case, every character that is not a letter
  or digit removed (spaces, dots, dashes, commas, brackets, "&"…). Blank (or nothing left) → `(none)`. So "Al-Futtaim
  Carillion L.L.C." and "AL FUTTAIM CARILLION LLC" are one subcontractor. The key is stable, URL-safe for Latin names and
  never stored as data (always derived), so changing the rule later needs no migration.
- **Display name** = the most frequent spelling in the selection (ties: first seen); all spellings are returned as `aliases`.
- Filter values for `subcontractor` may be names or keys; both are normalised with the same function.
- **Endpoints** (shape agreed with API engineer; schemas in `packages/contracts/src/subcontractor.ts`):
  - `GET /portfolio/subcontractors?logType=&projectIds=&from=&to=&…filters` → `{ items: SubcontractorDirectoryEntry[] }`,
    entry = `SubcontractorKpis` (counts + approval rate, latest rows) + `aliases: string[]` + `projectCount`. Visible ACTIVE
    projects only (same scope rules as `/portfolio/kpis`). `(none)` is listed but has no page.
  - `GET /portfolio/subcontractors/{key}?logType=&projectIds=&from=&to=` → `SubcontractorProfile`:
    `{ key, name, aliases, logType, tiles: KpiTiles` (summary, % first) `, totals: SubcontractorKpis,
    projects: [{ projectId, code, name, kpis: SubcontractorKpis, tiles: KpiTiles }]` (side by side, largest first)
    `, monthlyProgress: MonthlyProgress` (all their projects, every revision, as the template) `,
    progressByProject: [{ projectId, monthlyProgress }] }`. Unknown key in scope → 404.
  - Their records: the existing `GET /portfolio/submittals?logType=&subcontractor=<key>`.
  - Their KPIs on one project: the existing `GET /projects/{id}/kpis?logType=&subcontractor=<key>` (full dashboard shape).
- Domain helpers: `subcontractorKey`, `subcontractorDirectory(projects, options)`, `computeSubcontractorProfile(projects,
  key, options)`; the API (mock now, `reporting` later) only maps them to contracts.

## Consequences
- Easier: one partition key everywhere; SD rules automatically apply to AB; no combined figure can be produced by mistake.
- Contracts (api), schema (db), importer profile + sheet detection (importer), sync folder config (be), mock data with an AB
  log for at least one project, and every web page's log switch (fe-*) must change. Old `logType` lists in saved **web**
  URLs fall back to their first value in the UI (URL parsing only); the API itself answers 400 to several values.

### Contract details agreed with API engineer (20 Nov 2026)
- `LegacyLogType = SD | MS` for legacy uploads and legacy mapping; committing a legacy upload as AB = 400, problem code
  `LEGACY_AS_BUILT`.
- One log type per query (`LogTypeQuerySchema`, default SD) also on `/projects`, `/portfolio/projects`, `…/months`,
  `…/filter-options`, `…/snapshots/{month}/versions` and both export endpoints. `ProjectSummary` carries `logType` (the
  one queried) and `logTypes` (the logs the project has); its figures cover the queried log only. Admin row counts are
  per log type (`Record<LogType, number>`), never one summed number.
- `POST …/snapshots/{month}/close` takes an optional body `{ logType? }`; absent = close every log type that is not
  closed yet (one snapshot each). Re-close stays per log type with a reason (ADR-0010).
- A scalar query parameter sent twice is a 400 (no "last value wins").
- Existing month-end snapshots are unaffected (they were already per log type). A month is "fully closed" per log type.
- Subcontractor keys get coarser (punctuation ignored): the per-project Subcontractors table may merge spellings that were
  separate rows before; this is the intended D42 behaviour.
- docs/05 §12 (amendment of 20 Nov 2026) and docs/02 record this decision.

## Amendment (20 Nov 2026, API engineering, approved by the architect)
Contract additions consistent with B: `?logType=` (one value, default SD) also on `GET /projects`, `/portfolio/projects`
(`ProjectSummary` gains `logType` + `logTypes`), `.../months`, `.../filter-options`, `.../snapshots/{month}/versions` and the
month exports; `PortfolioSnapshot.logType`; `POST .../snapshots/{month}/close` takes an optional body `{ logType? }` (absent =
every log type); `ProjectAdminRow.submittals` is per log (`{ SD, MS, AB }`); a single-value query param sent twice is a 400;
an old-format upload committed as AB is a 400 (`errors[0].code = LEGACY_AS_BUILT`, `LegacyLogType = SD | MS`).
