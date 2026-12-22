# Contracts v2: impact of the unified templates (2026-10-20)

> **Note (2026-12-17):** the mock API, its demo accounts, `x-mock-user` and `/api/dev/reset-demo-data` described below were removed (ADR-0028); the web app runs on the real API only. The contract shapes are still current.

> **Note (2026-12-18, release 1.2.1):** the older generation of import routes, which no screen used, was removed (product
> owner decision): `POST /source-files/upload`, `POST /projects/{projectId}/source-files/upload`, `POST .../legacy-files`,
> `POST .../legacy-mapping`, `POST .../sync-runs/{runId}/undo`, `DELETE .../source-files/{fileId}`, `GET .../sync-runs`,
> `GET .../sync-runs/{runId}/skipped`, `GET .../row-warnings`, `GET /mapping-profiles` and `POST .../sync` (re-read the
> active file), with their schemas (`SyncRunPage`, `RowWarningPage`, `SkippedRowPage`, the list queries, `TriggerSync`,
> `UploadQuery` / `dryRun`, the upload field schemas, `LegacyUploadResult`, `ConfirmLegacyMapping`, `UndoImportResult`,
> `MappingProfile*`) and the ApiClient methods. Every log, unified or old-format, is imported in two steps:
> `POST /imports/analyse` then `POST /imports/{uploadId}/commit` (D30; an old-format layout is mapped with `mapping`).
> Undo, use again and delete are the Files actions (`/files/{fileId}/...`, D32). "Check now" is
> `POST /integrations/sharepoint/poll`. Rows below that name a removed route are struck through.
> The same day the pending-approval step was removed (product owner): `POST /projects/{projectId}/approve` and the client's
> `approveProject` are gone; a new project is ACTIVE at once (an upload of an unknown code is for admins only).
> `ProjectStatus` keeps `PENDING` for projects left pending from before; PATCH sets them ACTIVE or ARCHIVED.
> `POST /portfolio/snapshots/{month}/close` is asynchronous since then (M4): 202 `PortfolioCloseQueued`
> `{ month, queued: [{ projectId, code }] }`, one background job per project.

Sources: `docs/05-unified-template-brief.md`, ADR-0007 (import contract), ADR-0008 (SharePoint sync),
`docs/data/unified-template-spec.md`, the open questions Q1–Q14 (defaults apply until answered).
Docs only: no code has been changed. Field names for the mapping profile follow the canonical names in `docs/data/import-mapping.md`
when that file is updated; until then the names below were aligned with the data team's canonical camelCase names (message of 2026-10-20).

Decision on versioning: the shape of `Submittal`, `KpiSummary`, `Project` and the import flow all change, and no external consumer
exists yet (the mock is the only implementation). So this is **not** introduced as `/api/v2`: it replaces v1 in place, in one
coordinated change (section 8). The ADR for this is ADR-0007 plus the architect's amendment; the architect confirms.
After the first backend release, breaking changes go to `/api/v2` as in conventions section 1.

## 1. New and changed contracts

All dates: calendar dates `YYYY-MM-DD`, timestamps ISO 8601 UTC. Nullable = explicit `null`.

### 1.1 Enums and small types (new, `common.ts` / `project.ts`)
- `LogTypeSchema` = `SD | MS` (replaces `SubmittalTypeSchema` `SHOP_DRAWING | MATERIAL`; the value `MS`/`SD` matches the template sheet names).
- `RevisionStateSchema` = `L | S | X` (latest, superseded, closed by TR; a raw consultant code W is normalised to TR).
- `StatusCodeSchema` = `A | B | C | D | E | TR | UR | NS` plus `null` for a blank. The set is **data** (`Project.settings.statusCodes` /
  reference list), not a hard-coded enum in Zod: the schema validates `CodeSchema`, the reference list says which are valid. `W` exists only as a raw `consultantCode`; its `status` is normalised to `TR` (Q7 default), so the domain rules and enums know TR only.
- `StatusGroupSchema` (KPI bucket per status): `APPROVED` (A,B), `UNDER_REVIEW` (UR), `REJECTED` (C,D), `NOT_SUBMITTED` (NS), `OTHER` (E, TR). Replaces `KpiCategorySchema` `APPROVED | REJECTED | UNDER_REVIEW`.
- ~~`DateFieldSchema`~~ **dropped (product owner D5, see §10):** the date range always applies to Date Submitted, and to Planned Submission Date for NS rows.

### 1.2 Project (`project.ts`: CHANGE)
```
Project {
  id, code (C4, unique), name (C3), client (C5), consultant (C6), mainContractor (I3),
  reviewDaysRev0 (I4, int), reviewDaysResubmission (I5, int),
  sourceFiles: { SD: SourceFileRef | null, MS: SourceFileRef | null },   // current file per log type
  lastSyncedAt: timestamp | null,
  settings: { statusCodes, packageScopes REMOVED, buildings REMOVED, disciplines -> reference lists }
}
```
- `parties[]` is replaced by the explicit fields above. `settings.reviewPeriodDays` is replaced by the two review-day fields.
- `buildings` and `packageScopes` are removed: location is free text in SD (Location 1-3), distinct values come from `GET .../locations`.
- `ProjectSummary` (new, for the portfolio list): `{ id, code, name, client, lastSyncedAt, syncStatus, kpis: KpiFigures }`.
- `PackageSchema` and `GET .../packages`: **removed** (no package headers in the unified template).

### 1.3 Submittal row (`submittal.ts`: REPLACE)
Discriminated union on `logType`. All derived fields come from `@innovo/domain` (recalculated, ADR-0007 section 4), except `overdueDays`,
which is the Excel value as-is.
```
SubmittalCore {
  id, projectId, logType: 'SD' | 'MS',
  submittalRef (Submittal Ref. No.), rev (Rev., int >= 0), folderLink: string|null,
  discipline: string|null, subcontractor: string|null, subconTransmittalNo: string|null,
  workflowRef: string|null,                  // SD "Workflow Ref."; MS "Aconex / Workflow Ref."
  plannedSubmissionDate, dateSubmitted, dateReturned: date|null,
  consultantCode: string|null,               // raw, normalised (ADR-0007 section 8)
  remarks: string|null,
  // computed
  revisionState: 'L'|'S'|'X', status: string|null, statusDescription: string|null,
  submissionDelayDays: int|null, daysUnderReview: int|null,
  reviewPeriodDays: int, dueDate: date|null,
  overdueDays: int|null,                     // read from the file as-is
  customFields: Record<string, string|number|null>,
  source: { fileId, fileName, sheet, rowNumber },
  warnings: RowWarningCode[],                // codes only; full text in GET .../row-warnings
  removedFromSource: boolean,                // soft removal (ADR-0007 section 7)
  createdAt, updatedAt
}
SdSubmittal = SubmittalCore + { logType:'SD', category, location1, location2, location3, title, drawingNo, drawingTitle,
                                sheetCount: int|null, clearCopy: string|null, bbs: string|null, clearCopyFlag: boolean }
MsSubmittal = SubmittalCore + { logType:'MS', category: string|null, group: string|null, materialItem, materialDescription, manufacturer,
                                dateReceivedFromSubcon, consultantResponseRef, nextAction: string|null, sampleRequired,
                                sampleRef, sustainabilityReview, transmittalToSubcon, dateSentToSubcon }
Submittal = discriminatedUnion('logType', [SdSubmittal, MsSubmittal])
```
Notes: SD `group` does not exist (SD has Category, MS has Group; Discipline is derived from Category / Material Item). `SN` is not stored.
`isOverdue`, `daysElapsed`, `isLatestRevision`, `packageName`, `packageId`, `buildingCodes`, `disciplineCode`, `statusCode`, `title` (as a core field), `type`
are removed (replaced as above). `clearCopyFlag` = latest row, status B, Clear Copy is not "Y" (brief rule 9).

SUPERSEDED by section 11.1 (no create/update schemas; Technical Manager corrections instead). Former text: `CreateSubmittal` and `SubmittalUpdate` are derived from the Input columns
of the spec only, never from computed fields; `submittalRef`, `rev`, `logType` identify the row and never change. They are kept in the
contracts so the gate is a server setting and not a contract change.

### 1.4 Revision history (`RevisionHistory`: CHANGE)
`GET .../submittals/{id}/revisions` returns `{ items: Submittal[] }` for the same (project, logType, reference), oldest first, every
revision including S and X rows, with `revisionState` on each. `CreateRevision` (POST) is gated like the other log writes. [superseded 2026-10-20, see §11.1]

### 1.5 Comments and attachments (new, always allowed)
`SubmittalComment { id, submittalId, author: {id, name}, body (max 4000), createdAt }`, `CreateComment { body }`.
`GET .../comments?page=&pageSize=` (amended 22 Dec 2026; `CommentListQuery`, defaults 1 and 50, at most 200) answers the usual
page envelope, counted back from the newest: page 1 = the latest `pageSize` comments, page 2 = the ones before them. Inside a
page the comments run oldest to newest; `total` is the number of comments on the row. See conventions.md section 3.
`Attachment { id, submittalId, fileName, contentType, sizeBytes, uploadedBy, createdAt, downloadUrl }`. They hang off the stable
row identity (project, logType, submittalRef, rev), not the row id, so they survive a re-sync.

### 1.6 Filters (`submittal-query.ts`: REPLACE)
`SubmittalFilters` (shared by the register, KPIs and export):
`logType[]`, `discipline[]`, `group[]` (MS Group), `category[]` (SD Category), `subcontractor[]`, `status[]`, `revisionState[]` (default `L` for the register, section 7),
`location1[]`, `location2[]`, `location3[]` (SD only; if one is sent together with `logType=MS` only, 400 `VALIDATION_FAILED`; with both log types, MS rows are excluded from the result),
`from` + `to` (inclusive; on Date Submitted, NS rows on Planned Submission Date — product owner D5, §10; no `dateField`), `overdue` (boolean, overdueDays > 0), `q`, `sort`.
Portfolio endpoints add `projectIds[]` (restricted to the caller's memberships; ids the caller cannot see are ignored by the filter, never an error, and never leaked).
Sort fields: `submittalRef, rev, logType, discipline, category, group, subcontractor, status, plannedSubmissionDate, dateSubmitted, dateReturned, dueDate, daysUnderReview, overdueDays, submissionDelayDays`.

### 1.7 KPI summary (`kpi.ts`: REPLACE) [rates: see §11.4]
Portfolio rates (approvalRate) are computed from the summed counts, never by averaging project rates.
```
KpiSummary {
  scope: { projectIds: string[], filters: SubmittalFilters echo },
  totals: { total, approved (A+B), underReview (UR), reviseOrRejected (C+D), overdue, lateVsPlan, approvalRate (fraction 0..1, A+B / total) },
  statusDistribution: [{ status: A|B|C|UR|NS, label, count, share }],        // D, E, TR excluded (chart), still counted in total
  statusByGroup: [{ group: string, counts: Record<status, int> }],         // latest rows only; group = MS Group or SD Category
  byLogType: [{ logType, ...totals }],  byDiscipline: [{ discipline, ...totals }],  byProject: [{ projectId, code, name, ...totals }] (portfolio only),
  monthlyProgress: [{ month: 'YYYY-MM', submitted, approved, cumulativeApprovalRate }],   // 12 months ending in the report month
  reportDate: date,                 // the app's today (injectable server clock)
  fileLastSavedAt: timestamp | null // oldest lastModified among the files in scope, shown so users know how current the data is
}
```
All figures are counted on `L` rows only except `monthlyProgress`, which counts all revisions: `submitted` = rows with Date Submitted in the month,
`approved` = status A/B with Date Returned in the month, cumulative = running sums inside the window. `overdue` sums the Excel `overdueDays` > 0 on L rows.
`lateVsPlan` = status NS and `submissionDelayDays` > 0. The UI never recomputes any of it (CONTRIBUTING.md 4.6). `funnel`, `byBuilding`,
`byType` (now `byLogType`) and the `notSubmitted`/`submitted` counts are removed. **Changed 2026-10-20 (§10):** `rejection` vs target and
`Project.settings.rejectionTarget` are **kept**; `byLocation2` and `bySubcontractor` are added; `MonthlySnapshot` is **replaced** by the
versioned month-end snapshot contracts of §10 (ADR-0010).

### 1.8 Sync (new, `sync.ts`)
```
SourceFileRef { id, projectId|null, logType, sharepointItemId|null, eTag|null, path, fileName, lastModified, templateVersion|null,
                status: 'PENDING'|'ACTIVE'|'REJECTED'|'SUPERSEDED'|'MISSING', origin: 'SHAREPOINT'|'UPLOAD', lastSyncRunId|null }
SyncRun { id, trigger: 'SCHEDULE'|'MANUAL'|'UPLOAD', fileId, projectId|null, startedAt, finishedAt|null,
          status: 'RUNNING'|'SUCCEEDED'|'SUCCEEDED_WITH_WARNINGS'|'NEEDS_CONFIRMATION'|'REJECTED'|'FAILED',
          counts: { rows: int, new, changed, unchanged, removed, warnings, skipped },
          rejectReason: { code: FileRejectCode, message } | null, holds: SyncHold[], fileWarnings: FileWarning[] }
RowWarning { id, syncRunId, fileId, logType, row (Excel row), code: RowWarningCode, field|null, message }
SkippedRow { syncRunId, fileId, row, ref|null, reason: 'MISSING_MANDATORY'|'FORMULA_ERROR_IN_MANDATORY', fields: string[] }
FileWarning { syncRunId, fileId, code: FileWarningCode, message }
SyncHold { code: 'MANY_ROWS_REMOVED'|'EMPTY_FILE_WOULD_REMOVE_ALL'|'TOO_MANY_SKIPPED', message }   // file parsed but needs a user confirm before applying
RowWarningCode = UNKNOWN_STATUS | INVALID_REV | INVALID_DATE | INVALID_NUMBER | RETURNED_BEFORE_SUBMITTED | FUTURE_DATE | DUPLICATE_REF_REV |
                 UNKNOWN_CATEGORY | UNKNOWN_MATERIAL_ITEM | LOCATION_NOT_IN_LIST | VALUE_NOT_IN_LIST | OVERDUE_MISSING | FORMULA_ERROR | VALUE_TRUNCATED
FileWarningCode = HEADER_ALIAS_USED | DUPLICATE_HEADER | OPTIONAL_COLUMN_MISSING | CUSTOM_COLUMN_FOUND | TOO_MANY_CUSTOM_COLUMNS | LISTS_SHEET_MISSING |
                  HEADER_CELL_LABEL_MISMATCH | PROJECT_CODE_PLACEHOLDER | PROFILE_PARTIAL_MATCH
FileRejectCode  = FILE_UNREADABLE | SHEET_NOT_FOUND | HEADER_ROW_EMPTY | PROFILE_NOT_RECOGNISED | REQUIRED_COLUMN_MISSING | PROJECT_CODE_MISSING |
                  PROJECT_CODE_MISMATCH | REVIEW_DAYS_INVALID     // problem+json IMPORT_FILE_INVALID, code in errors[].code (size/type limits: NOT_XLSX, TOO_LARGE added by the API edge)
MappingProfile { id, templateVersion, logType, headerRow (9), firstDataRow (10), projectCells: Record<field, cellRef>,
                 fields: [{ field, required, aliases: string[], kind: 'input'|'calculated' }], createdAt }
ReferenceLists { categories: [{ name, discipline }], materialItems: [{ name, group, discipline }], disciplines: [{ code, name }],
                 groups: [{ name, discipline }], statusCodes: [{ code, label, description, nextAction, statusGroup }] }
```
Codes and shapes are those of `docs/data/import-mapping.md` section 10 (final). `DUPLICATE_REF_REV` replaces the
old error `DUPLICATE_KEY`: both rows are kept and warned (ADR-0007 section 7).

### 1.9 Kept as is
`common.ts`, `problem.ts` (new codes, see 2.1), `health.ts`, `query-string.ts` (new list keys registered in the shape),
`issue.ts` (Issues stay in the plan, built last, Q10 default), `Package*` excluded (see 1.2). [superseded 2026-10-20, see §11.3]

## 2. Existing files: keep / change / remove

### 2.1 `packages/contracts/src`
| File | Verdict | What |
|---|---|---|
| `common.ts` | keep | Add `LogTypeSchema`, `RevisionStateSchema`, `DateFieldSchema` (or put them in a new `enums.ts`). |
| `problem.ts` | change | Add problem codes `IMPORT_FILE_INVALID` details (`FileRejectCode` in `errors[].code`), `LOG_EDITS_DISABLED` (403), `SYNC_IN_PROGRESS` (409). |
| `health.ts` | keep | Optional: add `sync` block later; not needed now. |
| `project.ts` | change | Section 1.2. Remove `PackageScope*`, `PackageSchema`, `PackageList`, `buildings`, `KpiCategorySchema` (moves to `StatusGroupSchema`), `SubmittalTypeSchema` (becomes `LogTypeSchema`). Keep `StatusCodeDefinitionSchema` with `statusGroup`, `description`, `nextAction`. |
| `submittal.ts` | change (rewrite) | Section 1.3-1.5. |
| `submittal-query.ts` | change (rewrite) | Section 1.6; new `SUBMITTAL_QUERY_SHAPE.listKeys`; `submittal-query.test.ts` updated. |
| `kpi.ts` | change (rewrite) | Section 1.7; delete snapshot schemas. |
| `import.ts` | change (rewrite) | Becomes `sync.ts` (section 1.8). `ImportPreview`/`ImportConfirm`/`ImportResult` removed: the manual upload applies directly as a `SyncRun` (decision, section 3). |
| `issue.ts` | keep | Built last; no change now. | [superseded 2026-10-20, see §11.3]
| `subcontractor.ts` | remove | The per-subcontractor awarded-package table came from the legacy Detailed Summary sheet, which is not in the template. Replaced by the `subcontractors` distinct-values list for filters (section 3) and, if wanted later, `byDiscipline`-style KPI grouping. |
| `index.ts` | change | Exports follow the files above. |
| `domain-compat.test.ts` | change | Check contracts against the new `@innovo/domain` types (SD/MS row, KPI summary). |

### 2.2 `apps/web/src/shared/api`
| File | Verdict | What |
|---|---|---|
| `api-client.ts` | change | Interface per section 3: drop `listPackages`, `listSnapshots`, `previewImport`, `confirmImport`, `listSubcontractors`; add `listPortfolioProjects`, `getPortfolioKpis`, `getKpis(projectId, filters)`, `getReferenceLists`, `listLocations`/`listSubcontractors` (string lists), `listComments`/`addComment`, `listAttachments`/`uploadAttachment`/`deleteAttachment`, `listSourceFiles`, `listSyncRuns`, `listRowWarnings`, `triggerSync`, `uploadLogFile`, `listMappingProfiles`, `getAppConfig`. |
| `http-api-client.ts`, `http-transport.ts` | change | One method per new endpoint; multipart for uploads; blob for export. Tests (`http-api-client.test.ts`) follow. |
| `live-api-client.ts` | change | Stub updated to the new interface (still throws until the backend exists). |
| `query-keys.ts`, `use-invalidate-project.ts` | change | New keys: portfolio, sync, warnings, reference lists, comments, attachments; invalidate after sync/upload. |
| `config.ts`, `create-api-client*.ts`, `errors.ts`, `use-health.ts`, `index.ts` | keep | `errors.ts`: map new problem codes. |
| `contract/suite.ts`, `target.ts` | keep | Same harness: the suite runs against mock and live. |
| `contract/basics-tests.ts` | change | Projects now with code/client/review days; remove packages test; add reference lists and `getAppConfig`. |
| `contract/register-tests.ts` | change | Filters by logType, category/group, location (SD only), date range; default `L` rows; revision history lists S rows. |
| `contract/editing-tests.ts` | change | Two modes: with `ALLOW_LOG_EDITS=false` create/update/revision answer 403 `LOG_EDITS_DISABLED` and comments/attachments work; with `true` the old editing behaviour on the new fields. The mock exposes the flag via `getAppConfig`. | [superseded 2026-10-20, see §11.1]
| `contract/import-tests.ts` | change (rewrite) | Becomes `sync-tests.ts`: upload a fixture file, re-upload the same file = 0 changes (idempotent, same hash), bad file = 422 `IMPORT_FILE_INVALID` and last good data unchanged, duplicates kept with a warning, manual sync trigger, warnings list. Fixture: `docs/data/fixtures/ms-sample-expected.json` (report date 2026-10-19 injected, ADR-0006 amendment A1) (MS sample acceptance numbers 40/25/3/3/2/2/62.5%). |
| (new) `contract/kpi-tests.ts` | add | KPIs on the MS sample must equal the expected fixture; monthly progress window; portfolio equals the sum of project figures. |

### 2.3 `apps/web/src/mocks`
| File | Verdict | What |
|---|---|---|
| `handlers.ts`, `index.ts`, `browser.ts`, `msw-browser.server-stub.ts`, `context.ts`, `errors.ts`, `problem.ts`, `ids.ts` | keep | Register the new route files. |
| `routes/projects.ts` | change | New Project shape; remove `/packages`; add `/portfolio/projects`, `/reference-lists`, `/app-config`; keep `/api/dev/reset-demo-data`. |
| `routes/submittals.ts` | change | New filters and union rows; gate POST/PATCH/revisions by `ALLOW_LOG_EDITS`; add comments and attachments routes. |
| `routes/reporting.ts` | change | `/kpis` per section 1.7 (filters) plus `/api/portfolio/kpis`; delete `/snapshots` and `/subcontractors` (replaced by the lists). |
| `routes/imports.ts` | replace | `routes/sync.ts`: source files, sync runs, row warnings, trigger, upload. |
| `routes/exports.ts` | change | Filters of 1.6; one sheet per log type. |
| `routes/issues.ts` | keep | |
| `db.ts`, `store.ts`, `present.ts`, `submittal-service.ts`, `list-engine.ts` | change | New row shape and filters, storage key version bumped (old IndexedDB data dropped by the existing versioning), derived fields from `@innovo/domain`. |
| `import-plan.ts`, `import-apply.ts`, `import-service.ts` (+ tests) | replace | One `sync-service.ts`: parse with `packages/importer` (unified profile), upsert on (project, logType, submittalRef, rev) with the duplicate rule, soft-remove, record `SyncRun`/`RowWarning`. Same pure code the backend will run. |
| `*.test.ts` in `mocks` | change | Follow the above. |

`packages/domain` (not mine): needs the L/S/X, status, due date, delay, discipline/group, clear-copy functions and `computeKpis` with monthly progress. The mock must call them, never reimplement.

## 3. Endpoints (base `/api`, project data under `/api/projects/{projectId}`)

Kept / changed:
| Verb + path | Verdict | Notes |
|---|---|---|
| GET `/health` | keep | |
| GET `/projects` | change | `ProjectSummaryList` (with figures and sync status). |
| GET `/projects/{projectId}` | change | New Project. |
| GET `/projects/{projectId}/submittals` | change | `SubmittalFilters` + page/pageSize; response `SubmittalPage` of the union; default `revisionState=L`; `revisionState=L,S,X` shows all. |
| GET `/projects/{projectId}/submittals/{id}` | change | |
| GET `/projects/{projectId}/submittals/{id}/revisions` | change | Section 1.4. |
| POST / PATCH submittals, POST revisions | change | Gated (section 5). | [superseded 2026-10-20, see §11.1]
| GET `/projects/{projectId}/kpis` | change | `SubmittalFilters` as query; response `KpiSummary`. |
| GET `/projects/{projectId}/exports/submittals` | change | Filters; xlsx. Since 18 Dec 2026 (ADR-0031) `SubmittalExportQuery`: the filters and sort with whole months `fromMonth` / `toMonth` instead of `from` / `to`; the same for `/exports/corrections`. The `/portfolio/exports/*` routes were removed. |
| GET / PATCH `/projects/{projectId}/issues...` | keep | Built last. | [superseded 2026-10-20, see §11.3]
| POST `/dev/reset-demo-data` | keep | Mock only. |

Removed: `/packages`, `/snapshots`, `/imports`, `/imports/{previewId}/confirm`, `/subcontractors` (table).

New:
| Verb + path | Response | Permission |
|---|---|---|
| GET `/portfolio/projects` | `ProjectSummaryList` (all projects the caller may see) | `projects:read` |
| GET `/portfolio/kpis?projectIds=&logType=...` | `KpiSummary` (with `byProject`) | `kpis:read` |
| GET `/portfolio/submittals` | `SubmittalPage` across projects (`projectIds` filter) | `submittals:read` |
| GET `/projects/{projectId}/reference-lists` | `ReferenceLists` | `submittals:read` |
| GET `/projects/{projectId}/filter-options` | `{ subcontractors[], location1[], location2[], location3[], categories[], groups[], disciplines[] }` distinct values present in the data (location lists are SD only) | `submittals:read` |
| GET `/projects/{projectId}/source-files` | `SourceFileRef[]` | `sync:read` |
| ~~GET `/projects/{projectId}/sync-runs`~~ (removed 2026-12-18) | `SyncRunPage` (newest first; filter `fileId`, `status`) | `sync:read` |
| GET `/projects/{projectId}/sync-runs/{runId}` | `SyncRun` | `sync:read` |
| ~~GET `/projects/{projectId}/sync-runs/{runId}/skipped`~~ (removed 2026-12-18) | `SkippedRowPage` | `sync:read` |
| POST `/projects/{projectId}/sync-runs/{runId}/confirm` | `SyncRun`; applies a run in `NEEDS_CONFIRMATION` (a hold such as MANY_ROWS_REMOVED); `.../reject` discards it | `sync:run` |
| ~~GET `/projects/{projectId}/row-warnings`~~ (removed 2026-12-18) | `RowWarningPage` (skipped rows come from `.../sync-runs/{runId}/skipped`, file warnings are inside `SyncRun`) (filters `syncRunId`, `logType`, `code`; defaults to the latest run per file) | `sync:read` |
| ~~POST `/projects/{projectId}/sync`~~ (removed 2026-12-18) | body `{ logType?: SD|MS }` -> 202 `SyncRun` (RUNNING). 409 `SYNC_IN_PROGRESS` if one runs. | `sync:run` |
| ~~POST `/projects/{projectId}/source-files/upload`~~ (removed 2026-12-18) | multipart `file` (+ `logType`) -> 201 `SyncRun`. Manual fallback; the project is taken from C4. Same file bytes again = 200 with the previous run (idempotent). A rejected file = 422 `IMPORT_FILE_INVALID` with `errors[]` and the last good data stays live. | `sync:run` |
| ~~GET `/mapping-profiles`, GET `/mapping-profiles/{id}`~~ (removed 2026-12-18) | `MappingProfile` (read only now; POST/PUT/DELETE reserved for the admin screen later) | `mapping:read` (`mapping:write` later, admin) |
| GET `/projects/{projectId}/submittals/{id}/comments`, POST same | `SubmittalCommentPage`, `SubmittalComment` (201) | `comments:read` / `comments:write` |
| GET / POST `.../attachments`, GET `.../attachments/{attId}` (download), DELETE | `Attachment` | `attachments:read` / `attachments:write` |
| GET `/app-config` | `{ allowLogEdits: boolean, sharepointConfigured: boolean }` so the UI hides write controls | any authenticated |

The portfolio routes are not under a project id; scoping is enforced by the guard: the result contains only projects the caller is a member of.
Uploading to a project whose code in C4 does not match `{projectId}` is rejected with `PROJECT_CODE_MISMATCH`.

Query conventions for all new lists: as conventions section 3 (`page`, `pageSize`, `sort`, comma lists, `q`, unknown parameters = 400).
Date range: `from=2026-01-01&to=2026-09-30` (inclusive, both optional; Date Submitted, NS rows on Planned Submission Date — D5).

## 4. Export and import ordering rules (summary)
Upsert key (project, logType, submittalRef, rev) per ADR-0007 section 7; two rows with the same Ref.+Rev. in one file are both kept
(row order / Date Submitted added to the key) with a `DUPLICATE_REF_REV` warning; rows gone from the file are soft-removed
(`removedFromSource=true`, hidden from the register and KPIs by default, `includeRemoved=true` on the list shows them).

## 5. The ALLOW_LOG_EDITS gate (SUPERSEDED by section 11.1: Technical Manager corrections)
`GET /app-config` returns `allowLogEdits` (env `ALLOW_LOG_EDITS`, default `false`; the mock reads `NEXT_PUBLIC_ALLOW_LOG_EDITS`, default false). The refusal is a typed domain error mapped by the exception filter to 403 `LOG_EDITS_DISABLED` (ADR-0009, docs/02 section 7). The contract suite must assert it. [superseded 2026-10-20, see §11.1]

| Endpoint | `false` | `true` |
|---|---|---|
| POST `/submittals`, PATCH `/submittals/{id}`, POST `/submittals/{id}/revisions` | **403** `LOG_EDITS_DISABLED` (problem+json), checked before validation and permission details; the route stays in OpenAPI tagged `log-edit` | normal | [superseded 2026-10-20, see §11.1]
| comments, attachments (all verbs) | always on | always on |
| issues (when built) | always on (app-owned data) | always on |
| uploads, sync trigger | always on (they replace the data, they do not edit rows) | always on |
| reads, KPIs, export | always on | always on |

A 403 (not 404) is used because the resource exists and the reason is a policy; the UI hides the controls using `allowLogEdits` so users normally never see it.
When `true`, an edited log field is overwritten by the next sync (the file stays master), and the UI shows that warning. Edits never write back to Excel.

## 6. Security
Each new route has one permission (table above). Project scoping stays central (guard on `{projectId}`); portfolio routes filter by membership server-side.
Uploaded files: `.xlsx` only, size limit by env, scanned for macros not applicable (xlsx has none; `.xlsm` is rejected as `NOT_XLSX`). Attachments: allow-list of content types, size limit.
SharePoint credentials never appear in any response (`sharepointConfigured` is a boolean).

## 7. Defaults chosen (assumptions) [items 3 superseded 2026-10-20, see §11.3]
1. The register shows `L` rows by default (KPIs also count L only); a user can include S/X. Revision history shows all.
2. Rows skipped by the mandatory-field rule (Q4 default: Ref. + Rev. + Category/Material Item + planned or submitted date) are not stored and appear as skipped rows (`SkippedRow`, reason `MISSING_MANDATORY`).
3. Approval rate denominator is all L rows (Q8 default). [superseded 2026-10-20, see §11.3: confirmed, not a default]
4. A raw `W` code is normalised to status `TR`.
5. Status distribution excludes D, E, TR from the chart, but they remain in totals.

## 8. Breaking changes and migration order
Breaking: `Submittal` (renamed/removed fields, union), `SubmittalFilters`, `KpiSummary`, `Project`, `SubmittalType` -> `LogType` and its values,
status categories, removal of packages / snapshots / imports preview-confirm / subcontractor table, `Package*`, `ImportError` -> `RowWarning`.

Order (each step is green on lint, typecheck and tests before the next):
1. `packages/domain` (other owner): L/S/X, status, due date, delay, group/discipline lookups, new KPIs, monthly progress; fixture test against the MS sample.
2. `packages/contracts`: new files, then delete the old ones; update `domain-compat.test.ts`, regenerate and commit the OpenAPI file.
3. `packages/importer` (other owner): unified profile reader producing the contract's rows and warnings.
4. `apps/web/src/mocks`: seed in the new shape, `sync-service`, routes; mock tests.
5. `apps/web/src/shared/api`: interface, HTTP client, live stub, contract suite (the suite must pass against the mock first).
6. `apps/web/src/features/*`: screens move to the new hooks (frontend team); portfolio view added.
7. Backend (later): implements the same contracts; the contract suite runs against it.
The mock storage key is versioned, so browsers holding v1 demo data reset cleanly instead of failing validation.

## 9. Open items and contradictions
- `docs/01-domain-brief.md` section 4 and 8b and ADR-0005 amendment A1 still describe the old row model and `importKey`; the architect is amending ADR-0005. Conventions are updated here.
- The original brief mentioned `/api/v1/...`; the existing conventions have no version segment, and this document keeps that. Confirm.
- Field names and warning/rejection codes now follow `docs/data/import-mapping.md` (final). Added by me beyond it: run status `NEEDS_CONFIRMATION` and the confirm/reject endpoints for holds, and the API-edge codes NOT_XLSX / TOO_LARGE.
- Per-subcontractor "awarded" table and monthly snapshots from the old workbook disappear; the Progress and Subcontractor screens need redesign (frontend owner).

## 10. Product-owner decisions of 2026-10-20 (docs/05 §10, requirements D1–D8): changes to this document
This section **overrides** the earlier sections where they disagree. Follow-up in code: API (F2 re-run).

| Contract | Change |
|---|---|
| `Project` | add `status: 'PENDING' \| 'ACTIVE'` (D7) and `settings.rejectionTarget` (fraction, default 0.10, D3). `PENDING` projects are returned only to admins and are excluded from portfolio routes. |
| ~~`ProjectApproval` (new)~~ (removed 2026-12-18: no approval step) | `POST /api/projects/{projectId}/approve` body `{ userIds: Id[] }` (admin); sets `ACTIVE` and assigns users. `PUT /api/projects/{projectId}/members` to change users later. |
| Filters | no `dateField`; `from` / `to` (inclusive) apply to `dateSubmitted`, or `plannedSubmissionDate` for NS rows (D5); rows with neither are excluded when a range is set. |
| `KpiSummary` | keep `rejection: { rate, target, met }` (rate = reviseOrRejected ÷ the approval-rate denominator); add `bySubcontractor: SubcontractorKpis[]` (`name`, `total`, `approved`, `underReview`, `reviseOrRejected`, `overdue`) and `byLocation2: CodeBreakdown[]` (SD only; empty for MS). No `funnel` (D1). |
| `MonthEndSnapshot` (new, ADR-0010) | `{ projectId, logType, month: 'YYYY-MM', version, trigger: 'CLOSE'\|'RECLOSE', reason: string \| null, closedAt, closedBy, reportDate, kpis: KpiSummary, monthlyProgress, sourceFiles: { eTag, lastSavedAt }[] }` |
| `MonthEndSnapshotRow` (new) | the `SubmittalRow` shape as frozen at closing time (L rows only), paged like the register |
| `MonthStatus` (new) | `{ month, state: 'LIVE' \| 'NOT_CLOSED' \| 'CLOSED', latestVersion: number \| null }` for the Progress month list |
| Permissions | `snapshot:close` and `snapshot:reclose` are both **admin-only** (ADR-0010 A1, D10); close only for ended months; re-close needs `reason` (min 10 chars) |
| Rates (D11) | every count in `KpiSummary`, breakdowns, `SubcontractorKpis`, project rows and snapshots comes with its unrounded `rate` (0–1, `null` when the base is 0), computed by `packages/domain`: base = total latest rows, `overdue` ÷ `withConsultant` (new count: Date Submitted, no Date Returned), `lateVsPlan` ÷ `notSubmitted` (NS); breakdown rates ÷ the bar's total. Monthly progress: counts + `cumulativeApprovalRate`. docs/05 §10.9 | [superseded 2026-10-20, see §11.4: rates on summary shapes only]

New endpoints (project scope unless stated):
- `GET .../months?logType=` → `MonthStatus[]` (closed months + the current month as `LIVE`)
- `GET .../snapshots/{month}?logType=&version=` → `MonthEndSnapshot` (newest version by default); `GET .../snapshots/{month}/versions` → version list (audit trail)
- `GET .../snapshots/{month}/rows?logType=&page=` → frozen rows
- `POST .../snapshots/{month}/close` (admin; both log types) and `POST /api/portfolio/snapshots/{month}/close` (all active projects) · `POST .../snapshots/{month}/reclose` `{ logType?, reason }` (admin)
- `GET .../snapshots/{month}/export.xlsx` and `/export.pdf` (Innovo branding)
- `GET /api/portfolio/snapshots/{month}` → sum of the project snapshots of that month (rates recomputed)
- Closed months have **no** update or delete endpoints (405). Re-closing without `snapshot:reclose` → 403; missing reason → 400.

Mock (frontend phase): snapshots live in IndexedDB with the same shapes; nothing closes automatically — the admin closes a
month through the close route (ADR-0010 A1). Excel/PDF export is generated in the browser in mock mode. The contract suite covers: close → read-only,
close and re-close refused for non-admins (403), close of a month that has not ended refused (409), re-close without a reason
(400), re-close keeps the previous version, `LIVE` current month and `NOT_CLOSED` ended months; rates match the fixtures' `rates`.

## 11. Technical Department answers (rules R1-R7): overrides sections 5, 7 and 10 where they disagree
Design only, no code. Names marked (proposed) are to be aligned with `docs/data/import-mapping.md`.

### 11.1 Log edits replaced by Technical Manager corrections (R4, replaces section 5)
Excel is the master. Nobody creates rows or revisions in the app. Only the Technical Manager (permission `submittal:correct`) can correct
a log field after the fact, as an override that is never written back to Excel.
- **Removed from the contracts:** `CreateSubmittal`, `SubmittalUpdate`, `CreateRevision`. The endpoints `POST /submittals`, `PATCH /submittals/{id}` and
  `POST /submittals/{id}/revisions` do not exist (404, not 403). The `log-edit` OpenAPI tag disappears. `GET .../revisions` (history) stays.
- **`ALLOW_LOG_EDITS`** is now a kill switch for corrections only (default `true`; the mock reads `NEXT_PUBLIC_ALLOW_LOG_EDITS`). When `false`, the
  correction write endpoints refuse with 403 `LOG_EDITS_DISABLED` (typed domain error). Without `submittal:correct` they answer 403 `FORBIDDEN`. Reads of corrections stay on.
  `/app-config` returns `{ allowLogEdits, sharepointConfigured, correctableFields: { SD: string[], MS: string[] } }`. The UI shows the correct controls only if
  `allowLogEdits` is true and the user has `submittal:correct`; the caller's permissions come from `GET /me` (proposed): `{ id, name, permissions: string[], projectIds: string[] }`.
- **Correctable fields:** Input columns only (canonical names of `import-mapping.md` section 4, kind `input`). Not `submittalRef`, `rev`, `logType`, nor any calculated
  field, with one exception: `overdueDays` (read from Excel, so it can be corrected). `correctableFields` is the single list shared by UI and server.
```
Correction {
  id, projectId, submittalKey: { logType, submittalRef, rev },   // stable identity, survives re-sync
  submittalId, field, originalValue: string|number|null,         // Excel value when the correction was made
  correctedValue: string|number|null, reason (min 10, max 1000),
  status: 'ACTIVE' | 'RESOLVED_EXCEL_MATCHES' | 'SUPERSEDED' | 'CONFLICT' | 'REVERTED',
  createdBy: {id,name}, createdAt, resolvedAt|null, resolvedBy|null,
  resolution: 'AUTO_EXCEL_EQUALS'|'KEEP_CORRECTION'|'ACCEPT_EXCEL'|'REVERTED'|null
}
CreateCorrection  { field, value (typed by the field's kind; null clears), reason }
CorrectionConflict {
  id, projectId, correctionId, submittalKey, field,
  correctedValue, previousExcelValue, newExcelValue, detectedInSyncRunId, detectedAt,
  status: 'OPEN'|'RESOLVED', resolution: 'KEEP_CORRECTION'|'ACCEPT_EXCEL'|null, resolvedBy|null, resolvedAt|null, note: string|null
}
ResolveCorrectionConflict { resolution: 'keep' | 'acceptExcel', note?: string }
```
- **Row shape:** field values on the row are effective values (correction applied). `SubmittalCore` adds `corrected: boolean`, `correctedFields: string[]`,
  `hasOpenConflict: boolean`. Computed fields are recalculated by `@innovo/domain` from effective values (correcting `dateReturned` changes status and days under
  review); `overdueDays` is the corrected value or the Excel value as-is.
- **Sync rule (in `packages/domain`, not in sync code), per ACTIVE correction:** Excel now equals the correction -> `RESOLVED_EXCEL_MATCHES` (`AUTO_EXCEL_EQUALS`);
  Excel unchanged from `originalValue` -> stays ACTIVE; Excel changed to something else -> status `CONFLICT` and an OPEN `CorrectionConflict`. While a conflict is open the
  **correction stays applied** in the effective value and KPIs. `acceptExcel` -> Excel value used, correction `SUPERSEDED`. `keep` -> correction stays ACTIVE with
  `originalValue` updated to the new Excel value. A row soft-removed from Excel keeps its corrections (shown in history only).
- **Endpoints** (project scope):

| Verb + path | Response | Permission |
|---|---|---|
| POST `.../submittals/{id}/corrections` | `Correction` (201). 422 `FIELD_NOT_CORRECTABLE`; 400 on missing or short reason; 409 `CONFLICT` if that field has an OPEN conflict | `submittal:correct` |
| GET `.../submittals/{id}/corrections` | `CorrectionPage` (row audit trail, newest first, including resolved) | `submittals:read` |
| POST `.../corrections/{correctionId}/revert` body `{ reason }` | `Correction` (status `REVERTED`, Excel value used again) | `submittal:correct` |
| GET `.../corrections` | `CorrectionPage`, filters `status`, `logType`, `field`, `createdBy`, `from`, `to` (project audit trail) | `submittals:read` |
| GET `.../correction-conflicts` | `CorrectionConflictPage`, filter `status` (default `OPEN`) | `submittal:correct` |
| POST `.../correction-conflicts/{conflictId}/resolve` | `CorrectionConflict`, body `ResolveCorrectionConflict` | `submittal:correct` |

  Corrections are never deleted (no DELETE); every change is an audit record. Author and time come from the session, never from the body.
- **Contract suite:** `editing-tests.ts` becomes `corrections-tests.ts`: non-TM gets 403; reason mandatory; ref, rev and calculated fields refused; effective value, flag and
  KPIs change; re-sync with equal Excel auto-resolves; re-sync with a different value opens a conflict and keeps the correction; both resolutions; kill switch off -> 403
  `LOG_EDITS_DISABLED`; create-row, create-revision and PATCH routes answer 404.
- **Problem codes:** new `LOG_EDITS_DISABLED` (403) and `FIELD_NOT_CORRECTABLE` (422); `CONFLICT` reused.

### 11.2 Transitional legacy import (R1, Q5)
Old-format logs can be uploaded manually per project, for the current situation only (profile per `docs/data/legacy-logs.md`). The unified sync stays the target.
- **Rows:** `SubmittalCore.source: 'UNIFIED' | 'LEGACY'`, plus `retiredAt: timestamp|null`. Legacy fields the old log lacks are `null`. Legacy rows are history: **excluded from KPIs,
  monthly progress and the default register**. Filter `includeLegacy` (boolean, default false) adds them to the register and export; it never changes KPI figures.
  Revision history of a Ref. always includes legacy revisions of the same (logType, submittalRef) (Q6: old revisions appear).
- **Several files per project:** many LEGACY `SourceFileRef`s, at most one current UNIFIED per log type. `Project.sourceFiles` becomes
  `{ SD: SourceFileRef|null, MS: SourceFileRef|null, legacy: SourceFileRef[] }`; `SourceFileRef` adds `source`.
- **Upload:** `POST /projects/{projectId}/source-files/upload-legacy`, multipart `file`, `logType`, `legacyProfile` (id from `GET /legacy-profiles`; required, the old format is not
  auto-detected). Applies directly as a `SyncRun` (trigger `UPLOAD`). Rows upsert on (project, logType, `submittalRef`, `rev`, source). Permission `legacy:import` (admin, proposed).
  `GET /legacy-profiles` -> `LegacyProfileList` (`{ id, name, appliesTo: logType[], version }`), read-only; `MappingProfile` adds `kind: 'UNIFIED'|'LEGACY'`.
- **The switch hold:** the first successful unified sync of a (project, logType) that has legacy rows is held: `SyncHold.code = 'LEGACY_SWITCH'`, run status `NEEDS_CONFIRMATION`,
  message states the number of legacy rows to retire. `POST .../sync-runs/{runId}/confirm` (admin, permission `legacy:switch`, proposed) applies the unified rows and **retires** the
  legacy rows of that (project, logType): `retiredAt` set, still readable with `includeLegacy=true`, never deleted, never counted. Idempotent. `.../reject` keeps legacy active.
  Hold codes: `MANY_ROWS_REMOVED | EMPTY_FILE_WOULD_REMOVE_ALL | TOO_MANY_SKIPPED | LEGACY_SWITCH`.
- **Codes to align with data (proposed):** file rejection `LEGACY_PROFILE_NOT_RECOGNISED`, `LEGACY_PROFILE_REQUIRED`; hold `LEGACY_SWITCH`; row warning codes reuse the existing
  list; unmapped legacy status values give `UNKNOWN_STATUS`.
- **Contract suite:** legacy fixture upload -> legacy rows only with `includeLegacy`, KPIs unchanged; unified sync -> held `LEGACY_SWITCH`; confirm -> legacy retired, KPIs unified only;
  reject -> legacy stays; non-admin 403.

### 11.3 Approval rate, issues, W (R3, R5, Q7)
- Approval rate = (A+B) / **all latest rows including NS** (confirmed, Q8). Section 7 item 3 is a decision, not a default.
- Issues are managed in the app (no import) and are in scope from the start, mock included: `issue.ts` and its routes stay; permissions `issues:read` / `issues:write`; not affected by
  the corrections kill switch. The "built last" notes in sections 1.9 and 3 are void.
- W is normalised to TR (unchanged).

### 11.4 Rates only in summaries (R7, replaces the "Rates (D11)" row of section 10)
Summary shapes (dashboards, summary tile strips) show percent first and count second; detailed shapes carry counts and raw values as Excel shows them.

| Shape | Kind | Content |
|---|---|---|
| `KpiSummary.totals` | summary | `total` (number) + counts + `rates` for approved, underReview, reviseOrRejected, overdue (base `withConsultant`), lateVsPlan (base `notSubmitted`): unrounded fractions, `null` when the base is 0; new count `withConsultant` (Date Submitted set, Date Returned empty) |
| `statusDistribution`, `byLogType`, `byDiscipline`, `byProject`, `rejection` | summary | count + `share` / `rate` (divided by the bar's total) |
| `statusByGroup` | summary (chart) | counts per status |
| `SubcontractorKpis` (subcontractors table) | detailed | counts only (`total, approved, underReview, reviseOrRejected, overdue`), no rates (supersedes section 10) |
| `monthlyProgress` rows (progress table) | detailed | `submitted`, `approved` counts and `cumulativeApprovalRate` (the one rate Excel shows) |
| `byLocation2` and other tables | detailed | counts only |
| `MonthEndSnapshot` | both | `kpis` is a summary (rates included); `monthlyProgress`, subcontractor and register rows are detailed |
| `SubmittalCore`, `SyncRun`, `RowWarning`, `Issue`, project list rows (`ProjectSummary`) | detailed | raw values and counts; `ProjectSummary` adds `approvalRate` only |
| Portfolio | summary | rates from summed counts, never averaged |

`packages/domain` computes every rate; the UI only formats. A new detailed endpoint must not add a rate unless Excel shows it.

### 11.5 Delta on earlier sections
- 1.3: add `source`, `retiredAt`, `corrected`, `correctedFields`, `hasOpenConflict`; remove create/update schemas. 1.6: add `includeLegacy`, `corrected`, `hasOpenConflict` filters.
- 1.8: `SyncHold` adds `LEGACY_SWITCH`; `MappingProfile` adds `kind`.
- 2.2: `editing-tests.ts` -> `corrections-tests.ts`, add `legacy-tests.ts`. `api-client.ts` loses `createSubmittal`, `updateSubmittal`, `createRevision` and gains `createCorrection`,
  `listCorrections`, `revertCorrection`, `listCorrectionConflicts`, `resolveCorrectionConflict`, `uploadLegacyFile`, `listLegacyProfiles`, `getMe`.
- 2.3: `mocks/routes/submittals.ts` loses the write routes; new `mocks/routes/corrections.ts`; legacy upload in `routes/sync.ts`. Correction and conflict logic is a domain function shared by mock and backend.
- 3: drop POST/PATCH submittals and POST revisions from the table; `GET /app-config` adds `correctableFields`; new `GET /me`.
- 6: permissions `submittal:correct` (Technical Manager only), `legacy:import`, `legacy:switch` (admin).
- 8 migration order: `packages/domain` gains `applyCorrections` and conflict detection before contracts; the legacy profile before the legacy tests.

## 12. Alignment with ADR-0011 (legacy importer) and ADR-0012 (TM corrections), architect message 2026-10-20
Where this section and section 11 differ, **this section wins** (names and paths follow the ADRs). Everything else in 11 stands.

### 12.1 Corrections (ADR-0012)
- `Correction { id, submittalId, rowIdentity: { logType, submittalRef, rev }, field, excelValue (at correction time), correctedValue, reason (required, max 1000),
  status: 'ACTIVE'|'CONFLICT'|'RESOLVED'|'WITHDRAWN', resolution: 'AUTO_MATCHED'|'KEEP_CORRECTION'|'ACCEPT_EXCEL'|null, conflictExcelValue|null,
  createdBy, createdAt, resolvedBy|null, resolvedAt|null }`. Replaces the 11.1 `Correction` (statuses `RESOLVED_EXCEL_MATCHES`, `SUPERSEDED`, `REVERTED` and resolution
  `AUTO_EXCEL_EQUALS`, `REVERTED` are gone). Each change appends a record; nothing is edited in place; the list is the audit trail (who, when, old, new, reason).
  `CorrectionConflict` is not a separate resource: a conflict is a `Correction` with status `CONFLICT` and `conflictExcelValue`.
- Endpoints (project scope), replacing the 11.1 table:
  | Verb + path | Body / query | Response | Permission |
  |---|---|---|---|
  | POST `.../submittals/{id}/corrections` | `{ field, value, reason }` | `Correction` (201); 400 `FIELD_NOT_CORRECTABLE`; 400 missing reason | `submittal:correct` |
  | GET `.../submittals/{id}/corrections` | - | `CorrectionPage` (history of the row) | `submittals:read` |
  | POST `.../corrections/{cid}/withdraw` | `{ reason }` | `Correction` (`WITHDRAWN`, Excel value used again) | `submittal:correct` |
  | GET `.../corrections` | `status`, `logType`, `field`, `page` (`?status=CONFLICT` = the review list) | `CorrectionPage` | `submittals:read` (review list: `submittal:correct`) |
  | POST `.../corrections/{cid}/resolve` | `{ decision: 'KEEP_CORRECTION'\|'ACCEPT_EXCEL', reason? }` | `Correction` (`RESOLVED`) | `submittal:correct` |
  `.../correction-conflicts` endpoints and `ResolveCorrectionConflict` from 11.1 are removed. `KEEP_CORRECTION` keeps the corrected value effective (the stored `excelValue` is refreshed to the new Excel value so the same change does not conflict again).
- Correctable fields: the profile's Input fields except `submittalRef` and `rev`, plus `overdueDays`. Calculated fields and custom fields are **not** correctable in v1. Other fields: 400 `FIELD_NOT_CORRECTABLE`
  (not 422; replaces 11.1). `/app-config.correctableFields` stays.
- Row: values are effective. Add `corrections: [{ field, excelValue, correctedValue, status }]` and `correctedInApp: boolean` (replaces `corrected`, `correctedFields`, `hasOpenConflict`; a conflict is `corrections` with status `CONFLICT`). KPIs, exports and snapshots use effective values.
- Permission `submittal:correct` = Technical Manager role only; admin does not have it. `ALLOW_LOG_EDITS` kill switch default **true** (mock `NEXT_PUBLIC_ALLOW_LOG_EDITS` default true); `false` -> every correction write 403 `LOG_EDITS_DISABLED`; existing corrections stay in effect.
- Reconcile after each applied sync: Excel equals `correctedValue` -> `RESOLVED` / `AUTO_MATCHED`; Excel unchanged -> stays `ACTIVE`; Excel changed to another value -> `CONFLICT`, correction stays effective until the TM decides.
  `SyncRun.counts` adds `correctionsResolved` and `correctionsInConflict`.

### 12.2 Legacy (ADR-0011)
- (Removed 2026-12-18: old-format logs are imported through `/imports/analyse` + `/imports/{uploadId}/commit`.) ~~Upload: `POST /projects/{projectId}/legacy-files`~~ (multipart `file`, `logType`, `profileId`, optional `replacesFileId`), admin only, refused (409) once that project + log type has switched to unified. Replaces
  `.../source-files/upload-legacy` and `legacyProfile`. Profiles: `GET /mapping-profiles?kind=legacy&projectId=` (replaces `GET /legacy-profiles`).
- `SourceFileRef.origin` adds `LEGACY_UPLOAD`. Row: `source: 'UNIFIED'|'LEGACY'`, `retired: boolean` (replaces `retiredAt`), `overdueSource: 'EXCEL'|'CALCULATED'` (legacy files have no Overdue Days column, so it is calculated for those rows).
  Filter `includeRetired` (default false) replaces `includeLegacy`; retired legacy rows are excluded from KPIs and the default register but included in revision history.
- `SyncHold.code = 'LEGACY_SWITCH'` with `{ legacyRowsToRetire: number }`, confirmed by an admin (same confirm endpoint as other holds). New skipped-row reason `MEP_EXCLUDED` (`SkippedRow.reason` now `MISSING_MANDATORY | FORMULA_ERROR_IN_MANDATORY | MEP_EXCLUDED`).
- `legacy:import` (upload) and `legacy:switch` (confirm `LEGACY_SWITCH`) remain **named permissions**, granted to the admin role (team decision 2026-10-20). Routes check the permission, not the role.

### 12.3 Rates (R7): DECIDED 2026-10-20 (no rates on detailed shapes, except the Excel-shown ones)
The architect says contracts may return rates everywhere and R7 is only a display rule. The R7 decision (and section 11.4) is that **detailed shapes carry no rates**. This document follows that decision (section 11.4)
because a field that is never displayed is a field the UI could misuse; decided: section 11.4 stands.
Also confirmed: Q8 denominator includes NS and E (all latest rows); issues are in the app, no import, no "built last".

## 13. Legacy importer needs from the data team (docs/data/legacy-import-mapping.md, message 2026-10-20)
Adds to sections 11.2 and 12.2; no conflicts with them except where stated.
- **Profiles:** `MappingProfile` adds `profileId` (string, e.g. `legacy-i120-sd-v1`; 16 legacy profiles) and `legacy: boolean` (same meaning as `kind: 'LEGACY'`; contracts expose `kind`, `legacy` is derived, one source of truth is `kind`). A legacy profile carries its project code (no Project Code cell in old logs).
  Upload `profileId` is nullable: `null` = auto-detect by sheet name + header set; if two profiles tie the API answers 409 `CONFLICT` with `errors[]` listing the candidate `profileId`s and the client must choose. Manual only: sync never uses legacy profiles.
- **Row fields:** `source: 'UNIFIED' | 'LEGACY'` (uppercase in contracts; the importer's lowercase is mapped at the boundary) is part of the upsert key; add `revisionGroup: string` (default `upper(ref)`; legacy SD = `upper(ref)|upper(drawingNo)`; L/S/X compares `rev` within the group, a domain rule); `overdueSource: 'EXCEL' | 'CALCULATED'` (the importer's `file` maps to `EXCEL`); `retired: boolean` plus `retiredAt` (datetime or null) as in 12.2.
- **Codes:** row warning `UNKNOWN_DISCIPLINE`; file warnings `LEGACY_FILE`, `CATEGORY_NOT_TRACKED`, `HELPER_COLUMNS_IGNORED`; skipped reason `MISSING_MANDATORY` reused (and `MEP_EXCLUDED`, 12.2); legacy files never raise `PROJECT_CODE_*` or `REVIEW_DAYS_INVALID`. Legacy-specific rejections `LEGACY_PROFILE_NOT_RECOGNISED`, `LEGACY_PROFILE_REQUIRED` (11.2) stay unless data's `import-mapping.md` section 10 says otherwise.
- **Counts:** `SyncRun.counts` adds `mepExcluded` (rows dropped as MEP, not warnings), `normalisedStatuses` (count) and `skippedByReason: Record<reason, int>`.
- **CORRECTION_CONFLICT:** added to `RowWarningCode`. `RowWarning` gains an optional `details: Record<string, string|number|null> | null`; for this code `{ recordKey, field, excelOld, excelNew, correctionValue }`. It is informational: the actionable object is the `Correction` with status `CONFLICT` (12.1) and the warning links to it by `recordKey`. The override stays effective until a TM resolves it.
- **Corrections are separate from imported values:** the API never exposes a write path that changes the imported value; the row shows effective values and `corrections[]`, the original Excel value is in `Correction.excelValue`.
- **Volume (about 51k legacy records, largest file about 15.5k):** all list endpoints already page (max 200); the sync and legacy endpoints are asynchronous: upload returns 202 `SyncRun` (RUNNING) and the client polls `GET .../sync-runs/{runId}` (progress: `counts` fill as batches complete). The upload accepts `dryRun=true`: the run ends with status `DRY_RUN`, counts and warnings filled, nothing applied (this is the diff; there is no per-row diff list for legacy). The backend parses and upserts in batches (streamed), never one transaction for the file. `RowWarning` and skipped lists are paged (`page`, `pageSize`) and filterable by `code`.
  This replaces the "201 `SyncRun`" in 11.2 / section 3 for uploads: manual uploads (unified and legacy) return 202 and a run that may still be `RUNNING`; the mock completes it synchronously.

### 13.1 Corrections to section 13 after ADR-0011 (data team, 2026-10-20): these win
- **No auto-detect.** `profileId` is **required** on the legacy upload; missing -> 400 with rejection code `LEGACY_PROFILE_REQUIRED`; a profile that does not match the file -> 422 `IMPORT_FILE_INVALID` with `LEGACY_PROFILE_NOT_RECOGNISED`. The 409 "tie" rule in section 13 is void.
- **New rejection:** `LEGACY_UPLOAD_REFUSED` (that project + log type has already switched to unified); transport status 409, problem code `CONFLICT`, `errors[].code = LEGACY_UPLOAD_REFUSED`.
- **Review days** come from the project settings, not the legacy profile. The profile carries only the project code.
- **Identity of a legacy record:** [**superseded by §14: (project, logType, sourceFileId, ref, rev)**] (project, logType, `sourceFileId`, ref, drawingNo, rev) per ADR-0011 A1; `dateSubmitted` and occurrence/row order only tell apart duplicates of that key (ADR-0007 section 7 rule, `DUPLICATE_REF_REV` warning). The row adds `sourceFileId`; "replace file X" is the upload field `replacesFileId` (12.2). The register upsert key for unified rows is unchanged.
- **`LEGACY_SWITCH`** carries `{ legacyRowsToRetire }` (already in 12.2). MEP rows are reported in `skipped[]` with reason `MEP_EXCLUDED` and also counted in `counts.mepExcluded`.
- ~~`revisionGroup` stays on the row~~ [**superseded by §14: dropped**].

### 12.4 revisionGroup on the row and in revision history (ADR-0011 C1) [**superseded 2026-10-20 by §14: revisionGroup dropped**]
- `SubmittalCore.revisionGroup: string`: `upper(submittalRef)` for unified rows; for legacy SD rows (one row per drawing) `upper(submittalRef)|upper(drawingNo)`. Part of the row shape in 1.3 and 12.2.
- L/S/X is computed by comparing `rev` within the same (project, logType, revisionGroup) (domain rule).
- `GET .../submittals/{id}/revisions` returns all rows with the same (project, logType, `revisionGroup`), oldest `rev` first, including S, X and retired legacy rows; this replaces "same submittalRef" in 1.4. Filter `revisionGroup` is also accepted on the register list.

## 14. Q11: count per submittal (ADR-0011 A2): overrides sections 12.4, 13 and 13.1 where they disagree
- **`revisionGroup` is dropped** from the row shape and from the `revisionGroup` filter. Revision history (`GET .../submittals/{id}/revisions`) groups by (project, logType, `submittalRef`) again, oldest `rev` first, including S, X and retired legacy rows. L/S/X compares `rev` within the same `submittalRef`.
- **Legacy identity** = (project, logType, `sourceFileId`, `submittalRef`, `rev`). Legacy SD rows (one per drawing in the old log) are combined into one submittal record per that key; `dateSubmitted` and occurrence/row order only tell apart true duplicates (`DUPLICATE_REF_REV`).
- **Row:** legacy SD rows add `drawings: [{ drawingNo, title, status }]` (the combined drawing lines, empty array for unified rows and MS; shown in the detail drawer). The record's own `drawingNo` / `drawingTitle` are the first drawing's or null when several drawings differ. A submittal counts once in KPIs regardless of the number of drawings.
- **New row warnings:** `MIXED_DRAWING_STATUS` (drawings of one submittal carry different statuses; the record status follows the data team's combine rule in `legacy-import-mapping.md`) and `MIXED_DRAWING_VALUES` (other fields differ between the drawings). Added to `RowWarningCode`.
- Q12-Q14: no API impact.
- **Alignment with data (2026-10-20):** `drawingNo` / `drawingTitle` hold the first drawing (not null when drawings differ; this corrects the line above), `sheetCount` = number of drawing rows combined. `drawings[]` stays objects `{ drawingNo, title, status }` (the agreed shape; the importer may emit numbers only, the other fields then null). Volume drops to about 11k legacy records (largest file about 2.4k); the asynchronous 202 + polling design of section 13 stays as is.

## 15. ADR-0013: no SSO, admin-managed local accounts (2026-11-16)
Contracts in `packages/contracts/src/user.ts`; `Me` gains `mustChangePassword`; `AppConfig` gains `allowedEmailDomain`. Permission `users:manage` (admin only) guards the user routes. Sign-in is e-mail + password (no SSO, no OAuth redirect).

| Verb + path | Request -> response | Permission / errors |
|---|---|---|
| GET `/users` | `UserList` (`User` = `{ id, email, name, role, status ACTIVE\|DISABLED, mustChangePassword, projectIds }`, never a password or hash) | `users:manage`; 403 otherwise |
| POST `/users` | `CreateUser { email, name, role, projectIds? }` -> 201 `{ user, temporaryPassword }` | `users:manage`; 400 `EMAIL_DOMAIN_NOT_ALLOWED` (must end with `@ALLOWED_EMAIL_DOMAIN`, default `innovogroup.com`, case-insensitive), 409 `EMAIL_TAKEN` (case-insensitive), 400 `VALIDATION_FAILED` |
| PATCH `/users/{id}` | `UpdateUser { name?, role?, status?, projectIds? }` -> `User` | `users:manage`; 404; 409 `CONFLICT` for the last active admin (cannot be disabled or demoted), and with `errors[0].code` `OWN_ACCOUNT` when admins disable or demote themselves |
| POST `/users/{id}/reset-password` | -> `{ temporaryPassword }` (also unlocks, sets `mustChangePassword`) | `users:manage`; 404 |
| POST `/auth/login` | `{ email, password }` -> `Me` | public; 401 `INVALID_CREDENTIALS` (unknown e-mail, wrong password and disabled account look the same), 423 `ACCOUNT_LOCKED` after 5 failures (`MAX_FAILED_LOGINS`) until an admin resets the password |
| POST `/auth/logout` | -> 204 | any |
| POST `/auth/change-password` | `{ currentPassword, newPassword }` (min 12 chars, different from the current) -> 204; clears `mustChangePassword` | signed in; 401 `INVALID_CREDENTIALS` for a wrong current password |
| GET `/me` | `Me` incl. `mustChangePassword` | 401 `UNAUTHENTICATED` when not signed in |

- The temporary password is random (>= 16 characters, no look-alike characters) and is returned **once**, in the create and reset answers; the server keeps only a hash. The UI shows it with a copy button and a warning, and sends a signed-in user with `mustChangePassword` to the change-password screen first.
- `projectIds` on a user is the project membership; it is the same data as `Project.memberIds` (one source of truth, `PATCH /users/{id}` and `PUT /projects/{id}/members` both change it).
- **Mock only:** demo accounts `admin@`, `tm@`, `engineer@`, `viewer@` + the allowed domain, passwords `Demo-Amira-2026!`, `Demo-Tariq-2026!`, `Demo-Elena-2026!`, `Demo-Victor-2026!` (`apps/web/src/mocks/users.ts`; D61: no password may contain the e-mail name); the mock stores only a salted SHA-256 hash. Before anybody signs in the mock acts as the demo admin; after `POST /auth/logout` it answers 401. The `x-mock-user` header (contract tests) and `POST /dev/session` stay mock-only helpers.
- Other changes in this step: `BreakdownBar.withConsultant`; `MonthlyProgressPoint.cumulativeApprovalRate` is not capped at 1 (it can exceed 100 % when rows submitted before the window are returned inside it); problem codes `EMAIL_DOMAIN_NOT_ALLOWED`, `EMAIL_TAKEN`, `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED` (423).
- **Session note for F3 (login screen):** the mock's "before anybody signs in it acts as the demo admin" is a stopgap for the frontend phase before a login screen exists. When F3 adds the login screen it must change to the real behaviour: with no session, `GET /me` and every other route answer 401 `UNAUTHENTICATED` and the app redirects to the login page. Only the `x-mock-user` header (contract tests) keeps bypassing the password.

## 16. Security review fixes (F4 review): rules the backend keeps (B2)
- **Never in the backend:** `/api/dev/*` routes and the `x-mock-user` impersonation header exist only in the browser mock, only when `NEXT_PUBLIC_API_MODE=mock` and `NODE_ENV !== 'production'`. The backend has no such route or header. `GET /dev/demo-accounts` lists the demo logins for the login page of the mock.
- **Upload by Project Code (H1):** a user who uploads without a `projectId` reaches only projects they may see: a project they cannot see answers 404 (PENDING projects stay hidden), dry runs included. An unknown code creates a PENDING project only for `projects:approve` (admin); other users get 403.
- **Held runs (M4):** confirming or rejecting a held legacy run needs `legacy:import`; a `LEGACY_SWITCH` hold also needs `legacy:switch`.
- **Request size limits (M2), in `packages/contracts/src/common.ts`:** short text 200 (`MAX_SHORT_TEXT`), long text 2000 (`MAX_LONG_TEXT`: reasons, comments, suggestions, correction values), ids 100 characters, id lists 500 (`MAX_ID_LIST`), filter/code lists 100 (`MAX_FILTER_VALUES`), issue `buildingCodes` 50, correction `field` 60.
- **Downloads (M3):** stored attachment names are cut to `[A-Za-z0-9._-]` (max 100); the content type comes from the extension allow-list (pdf, png, jpg/jpeg, txt, xlsx, docx), never from the client; every download carries `Content-Disposition: attachment; filename="..."; filename*=UTF-8''...` and `X-Content-Type-Options: nosniff`.
- **Sign-in throttling (M5):** one failed-attempt counter per e-mail address, shared by login and change-password (wrong current password counts). 5 failures lock the address for 15 minutes, **also for e-mails that have no account**, so unknown and real addresses answer identically (401, then 423); a password hash is always compared, so the work does not reveal whether an account exists. An admin password reset clears the counter.
- **Attachment delete (L3):** the uploader, a Technical Manager (`submittal:correct`) or an admin; everyone else 403.
- **Config faults:** a status code missing from the project settings (`UNKNOWN_STATUS_CODE`) is a 500 `INTERNAL` configuration problem, not a 400.
- New contract schemas: `UploadQuery` (`dryRun`), `UnifiedUploadFields` (`logType`), `SnapshotExportFormat` (`xlsx|pdf`); the web client and the mock use them.
