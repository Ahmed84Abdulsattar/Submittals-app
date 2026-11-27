# ADR-0005: Domain types and KPI rules shared by importer, mock API and backend
- Status: Accepted (amended 2026-10-15, step F4: re-import identity, check context, package scopes, subcontractor summary;
  amended 2026-10-20, A5: business definitions partly superseded by ADR-0007 / ADR-0008 and docs/05; see "Amendments")
- Date: 2026-10-15
- Deciders: Architect, engineering team

## Context
In the frontend-first phase (ADR-0003), three consumers need the same business vocabulary and rules:
the importer (`packages/importer`, Excel → records), the mock API (`apps/web/src/mocks`, KPIs and edits), and later the
NestJS modules (`submittals`, `reporting`, `importing`). CONTRIBUTING.md 4.6 requires KPIs to be computed in exactly one place,
and 4.7 requires every project-specific value (status codes, buildings, disciplines, the 10% target) to be data.
Some definitions were open: what counts as "submitted", how days elapsed are counted, and what the dashboard needs
so the UI never recomputes anything.

## Options considered
1. **Each consumer keeps its own types; contracts are the only shared shape.** No new package, but the importer would
   produce contract DTOs (transport shapes with ids, pagination) and every consumer would re-implement the rules.
2. **Rules inside `apps/api/src/modules/reporting/domain` and copied into the mock.** Matches docs/02 for the backend, but two copies
   drift, and the backend does not exist yet.
3. **One pure package `@innovo/domain`** holding entity types, code-list settings and the rules. It has no dependencies
   and is used by importer, contracts, mock and backend modules.

## Decision
Option 3. `packages/domain` is pure TypeScript with no npm or workspace dependencies (dependency-cruiser rule `domain-is-pure`).
It owns:

| Area | Exports |
|---|---|
| Settings (data) | `ProjectSettings` {statusCodes[{code,label,category}], disciplines, buildings: `CodeListEntry`{code,name,aliases}, rejectionTarget, reviewPeriodDays, packageScopes?: `PackageScopeRules`}, `Project`, `categoryOf`, `resolveCode`, `packageScopeOf` |
| Entities | `SubmittalData` (importer output, no id), `Submittal` (+id, projectId), `Package`/`PackageScope`, `Subcontractor`, `IssueData` (importer output, no id) / `Issue` (+id), `IssueType`, `MonthlySnapshot` |
| Rules | `computeKpis` → `KpiSummary`; `computeKpiFigures` (totals of one group, e.g. a subcontractor); `daysElapsed`, `isReviewOverdue`, `isSubmissionLate`; `checkSubmittal(row, settings, context)`; `submittalMatchKey`; `importKeyFor`, `storedMatchKey`, `matchKeysOf`, `matchImport`; `summarizeSubcontractors`; `latestRevisionIds`, `nextRevision`, `underReviewStatusCode`; `buildMonthlySnapshot`, `snapshotFromKpis`, `mergeSnapshot` |
| Errors | `DomainError` subclasses with a stable `code` (`UNKNOWN_STATUS_CODE`, `INVALID_DATE`, `INCONSISTENT_COUNTS`, `MISSING_STATUS_CATEGORY`, `NOT_LATEST_REVISION`) |
| Seed | `defaultI128Settings`, `i128ProjectSeed`: data for the mock and tests. Rule files may not import it (ESLint rule in `packages/domain/eslint.config.mjs`). |

> **2026-10-20:** the business definitions below describe the old i128 log (docs/01). Where they differ from
> docs/05 and ADR-0007 / ADR-0008, amendment A5 says what is superseded. The package decision itself is unchanged.

Business definitions fixed here (docs/01 §5 confirmed rules plus the gaps they left):
- **One log row = one submittal.** No de-duplication by reference; revisions are separate submittals linked by `reference`.
- **Status → KPI category is data.** The categories `APPROVED | REJECTED | UNDER_REVIEW` are fixed; which codes map to
  them is per project (i-128: B, C, UR). An unconfigured code throws `UnknownStatusCodeError` rather than being silently skipped.
- **Submitted = the row has a status code.** The status is mandatory in the log while dates are often missing, and this keeps
  the arithmetic closed: total = notSubmitted + submitted, submitted = approved + rejected + underReview.
  A row with no status is planned. `checkSubmittal` rejects a submission date without a status (`STATUS_REQUIRED_WHEN_SUBMITTED`).
- **% approved = approved ÷ total; % rejected = rejected ÷ submitted;** the target is met when % rejected < target (strictly).
  An empty population gives 0, not NaN.
- **No rounding in the domain.** Rates are raw fractions from 0 to 1, and the UI formats them.
- **Days elapsed** = respondedAt − submittedAt; while no response is recorded, today − submittedAt; null when not submitted.
  These are calendar days on ISO dates (`YYYY-MM-DD`). Business dates are never timestamps. Never negative: a negative result
  (response before submission, Submitted after today) is `null`, not 0, because 0 would claim a same-day response (amendment A2).
- **Overdue** = category UNDER_REVIEW, no response, and days elapsed > `reviewPeriodDays` (project data; i-128 seed = 14, **[CONFIRM]**).
- **Breakdowns:** configured codes are listed in settings order with zero rows kept; unknown codes are appended. A submittal covering
  several buildings counts once in each building, so building rows can sum to more than the total. A row may have no building
  (467 of 503 i-128 Material rows); it counts in no building row.
- **Rule severity:** `checkSubmittal` violations are ERROR (row rejected: import error / HTTP 400) or WARNING (row kept and
  reported). Severity depends on the `CheckContext` (`create | edit | import`, amendment A2): `RESPONSE_BEFORE_SUBMISSION` is a
  WARNING for `import` (the real log contains such rows) and an ERROR for `create`/`edit`; every other rule is always an ERROR.
  The importer reports problems per cell itself (with sheet/row/column) and does not call `checkSubmittal`; the mock/API call it on
  every create and edit. Invariant: a row the importer accepts has no ERROR from `checkSubmittal(…, 'import')`.
- **KpiSummary** carries everything the dashboard, pipeline and progress screens show: totals (the 6 tiles), rejection vs target,
  status donut, Shop Drawing vs Material, by discipline, by building, funnel (Total → Submitted → Under review → Approved / Revise & resubmit).
- **Monthly snapshots** hold one record per month, and the incoming snapshot replaces the existing one (`mergeSnapshot`), except that a
  `WORKBOOK_SUMMARY` month never replaces an `IMPORT`/`MANUAL` one (every workbook repeats the old summary sheet). Each
  snapshot stores the target in force that month. Snapshots built from the workbook summary (`WORKBOOK_SUMMARY`) are allowed to differ from
  the row counts (docs/01 §5). The workbook's "Progress Comparison" sheet only has total and approved, so `SnapshotFigures`
  keeps rejected / under review / submitted / % rejected as `null` (unknown) for such months instead of inventing zeros;
  `rejection` is then `null`. IMPORT snapshots always have every figure.
- **New revision** (`nextRevision`): only the latest revision of a reference may be revised (`NotLatestRevisionError`, 409); it is copied as
  rev + 1 with the project's UNDER_REVIEW status, no response and no planned date.
- **Import identity:** a workbook row is identified by reference + revision + submittedAt (`submittalMatchKey`); a stored row
  by its immutable `importKey` when it has one (amendment A1).
- **Re-import is non-destructive** (team decision, 2026-10-15, [CONFIRM] with the technical department): stored rows that are
  missing from the new workbook are KEPT; the preview shows their count ("N rows in the app are not in this file — kept").

## Consequences
+ One implementation of every rule. The mock, the backend and the importer acceptance tests agree by construction.
+ New projects are data: different status codes, targets and code lists need no code change.
+ `packages/contracts` may depend on `@innovo/domain` to anchor its Zod schemas to the domain types (type-level checks).
− The domain `Submittal` is row-shaped (one revision per record). The logical DB model (docs/02 §5) splits reference-level
  data (SUBMITTAL) from REVISION. The database engineer maps between them in the repository, and the read model stays row-shaped.
− `docs/02` §4's `review-workflow` state (PLANNED/SUBMITTED/UNDER_REVIEW/RESPONDED) is derived from `statusCode` and dates, not stored.
− The backend `reporting` module wraps `computeKpis` (its `domain/` folder re-exports or delegates to it) instead of owning a copy.
  This becomes part of the B1 decision on compiling TS-source packages (ADR-0003 follow-up).
- Follow-up [CONFIRM] with the technical department: building names (the log holds 26 codes, not the 31 docs/01 mentions); names for disciplines LS/OT/RF;
  the consultant review period; Issue status/risk values (to become code lists).

## Amendments (2026-10-15, step F4 review fixes; team decisions D1, D2)
**A1 Re-import identity (Q-H1, D1).** Matching stored rows on `submittalMatchKey` broke as soon as a user edited Submitted
in the app: the next import of the same file no longer found the row and created a duplicate (total 1,695 → 1,696).
- A row created by an import stores `importKey = importKeyFor(row)` (= `submittalMatchKey` at that time). It is immutable:
  edits never change it. Rows created in the app have no importKey and match on their current natural key; when an import
  matches one, it adopts that key (`ImportMatchPair.importKey`), so later edits keep matching.
- `matchImport(incoming, stored)` is the single matching rule (mock now, `importing` module later): matched pairs, new rows,
  in-file duplicates (ignored) and `notInFile` (kept). When two stored rows share a key, the imported row wins.
- Create/edit uniqueness checks a row's natural key against every key a stored row occupies (`matchKeysOf`).
- A field edited in the app (including Submitted) that differs from the file shows as a field diff on re-import.
- importKey is storage-only; it is not part of the public `Submittal` contract. The backend stores it as a nullable column
  on the revision row (database engineer, when the `importing` module is built).

**A2 Check context (Q-M1, D2).** `checkSubmittal(row, settings, context)` with `CheckContext = 'create' | 'edit' | 'import'`
(required, so no caller can silently get the lenient import severity). `RESPONSE_BEFORE_SUBMISSION` is an ERROR for create/edit
(save refused, field error on `respondedAt`) and a WARNING for import. `daysElapsed` returns `null` for a negative result.
Consequence: a legacy row imported with a response before its submission must have its dates corrected before any other edit
to that row can be saved; the field error says which field.

**A3 Package scopes are project data (C-H2).** `ProjectSettings.packageScopes?: PackageScopeRules`
{ `directPackages` per log (package slugs), `defaultScope` }; `packageScopeOf(slug, type, settings)` applies them (absent = every
package DIRECT). The i-128 lists moved from the importer's `I128_IMPORT_OPTIONS` into the i-128 seed, so callers pass the
project's settings and never branch on the project code (CONTRIBUTING.md 4.7).

**A4 Subcontractor summary (C-M6).** `summarizeSubcontractors` → `SubcontractorSummary { count, awarded }` (awarded = has an
award date); the API returns it with the subcontractor list, so the screen counts nothing itself.

## Amendment A5 (2026-10-20, unified templates; ADR-0007, ADR-0008, docs/05)
All projects now use the unified Shop Drawing (SD) and Material Submittal (MS) logs, synced from SharePoint. The decision
(one pure `@innovo/domain` package for importer, mock and backend; settings passed as parameters; no rounding; ISO dates;
`DomainError` codes; contracts may depend on the package) **stays**. These parts of the definitions above are superseded:

| Was (i128 log) | Now |
|---|---|
| One log row = one submittal; KPIs count every row | Rows stay record-shaped (one row = one revision), but **KPIs count only the latest revision `L`**; `S` (superseded) and `X` (TR) are excluded. Monthly progress is the exception and counts every revision (docs/02 §5b). |
| KPI categories `APPROVED`, `REJECTED`, `UNDER_REVIEW`; i128 codes B, C, UR | Consultant codes A B C D E TR, calculated UR / NS; numeric 1→A 2→B 3→C 4→E. Approved = A + B, Revise / Rejected = C + D. Code → KPI category stays project data. |
| Submitted = the row has a status code; no status = planned | Status = consultant code, else **UR** when Date Submitted is filled, else **NS** when Planned Submission Date is filled. |
| % rejected = rejected ÷ submitted vs a 10% target | Not a unified KPI (dropped until requested) [**superseded 2026-10-20 by A6: kept as per-project target**]. Approval rate = Approved ÷ Total latest rows (open question 8; **confirmed 2026-10-20, Q8**). |
| One `reviewPeriodDays`; overdue computed from days elapsed | Two review periods per project (Rev 0 = I4, resubmission = I5) for due date. **Overdue Days is read from the Excel as-is** (ADR-0007 §4). Days under review keeps the "never negative → `null`" rule of A2. |
| Breakdowns by building / Shop Drawing vs Material | By log type, discipline, group / category, subcontractor and location (SD only, 3 lines). |
| Monthly snapshots (`WORKBOOK_SUMMARY` / `IMPORT` / `MANUAL`) | Monthly progress computed from row dates (12 months); no snapshot table in data model v2 [**superseded 2026-10-20 by A6 / ADR-0010: frozen month-end snapshots**]. |
| A1 import identity: immutable `importKey` = `reference`+`revisionNo`+`submittedAt` | **Superseded by ADR-0007 §7:** upsert key (project, log type, Submittal Ref. No., Rev.); Date Submitted / row order are added only to tell apart duplicates of the same Ref.+Rev. in one file. No `importKey`: the Excel is the master, so key fields are not edited in the app. |
| Re-import keeps rows missing from the file | Rows missing from the file are marked removed (soft), not deleted (ADR-0007 §7). |
| A2 `checkSubmittal` severity per `create` / `edit` / `import` | Import problems are row warnings or a rejected file (ADR-0007 §2, §8). `create` / `edit` checks apply only when `ALLOW_LOG_EDITS=true` (question Q9) [**superseded 2026-10-20 by ADR-0012: no create / edit; field corrections only**]. |
| A3 package scopes, A4 subcontractor summary | No source in the unified templates; unused. Subcontractor is a filter value from the log. |
| Seed `defaultI128Settings` / `i128ProjectSeed` | Unified v1 default code lists (`docs/data/reference/*-lists.csv`) and a sample project. |

Acceptance numbers: the expected values in `docs/data/fixtures/ms-sample-expected.json` (report date 2026-10-19) replace the
i128 September figures. The architect reworks the package exports accordingly (target list in docs/02 §5b).

## Amendment A6 (2026-10-20, product-owner decisions D1–D8; docs/05 §10)
These rows of the A5 table are changed again:
- **Rejection target:** kept as project setting `rejectionTarget` (default 0.10). Rejection rate = Revise / Rejected ÷ the
  Approval-rate denominator (confirmed, Q8), compared with the target ("met" when strictly below).
- **Breakdowns:** add KPIs **per subcontractor** (total, approved, under review, revise/rejected, overdue) and bars by
  **Location 2 – Building / Block** (SD only). The funnel is retired.
- **Monthly snapshots:** kept as **frozen month-end snapshots** (ADR-0010) built by a new `buildMonthEndSnapshot`; the old
  `buildMonthlySnapshot` / `mergeSnapshot` / `WORKBOOK_SUMMARY` logic is replaced (closed months are versioned, never merged).

## Amendment A7 (2026-10-20, Technical Department answers Q5, Q6, Q8, Q9; ADR-0011, ADR-0012)
- **Q8 confirmed:** the approval-rate denominator is all latest rows, including NS and E.
- New rules for the package: `applyCorrections` / `reconcileCorrections` (ADR-0012), and the calculated overdue for legacy rows
  with `overdueSource` (ADR-0011). Rules receive the effective (corrected) values. `nextRevision` and `checkSubmittal`'s `create`
  context are dropped: no row or revision is created in the app.
