# 02 — Architecture

Style: **modular monolith** with **clean/hexagonal layering** inside each module.
Why: one deployable is simple to run for a single company, but strict module boundaries mean any
module (e.g. `reporting` or `importing`) can be extracted into its own service later without rewrites.
See `adr/0001-stack-and-architecture.md`.

Diagrams are Mermaid blocks (GitHub renders them); the same sources are kept as `.mmd` files in `diagrams/`.
Update this file and the diagrams whenever a module, queue or external dependency is added (CONTRIBUTING.md §6).
Overview pages: `architecture/overview.md`, `architecture/data-model.md`, `architecture/data-flow.md`,
`architecture/security.md`, `architecture/deployment.md`.

Business rules come from `05-unified-template-brief.md` (unified SD + MS templates, As Built = SD template per ADR-0015, all projects); the import contract is
ADR-0007 and the SharePoint sync is ADR-0008. Updated 2026-10-20 for the unified templates, and again for the Technical
Department's answers: transitional legacy importer (ADR-0011), Technical Manager corrections (ADR-0012), issues in the app.

## 1. System context
Source: `diagrams/1-system-context.mmd`. The platform sends no e-mail; notices are shown in the app (D62).

```mermaid
flowchart LR
  DC["Document Controller"]:::p
  ENG["Engineers"]:::p
  MGT["Management"]:::p
  TM["Technical Manager"]:::p
  ADM["Admin<br/>creates users (@innovogroup.com),<br/>closes months"]:::p
  CONS["Consultant (per project)<br/>responses by letter"]:::ext
  SP[("SharePoint<br/>unified SD, MS and AB logs<br/>one of each per project")]:::ext
  SYS["Submittals Platform"]:::sys
  DC -->|"maintains the logs in Excel"| SP
  SP -->|"Microsoft Graph: delta poll, read only"| SYS
  DC -->|"manual upload, legacy logs, comments"| SYS
  TM -->|"corrections with reason, conflict review"| SYS
  ENG -->|"register, comments, attachments, issues"| SYS
  MGT -->|"portfolio and project dashboards, exports"| SYS
  ADM -->|"users, roles, projects, month close"| SYS
  CONS -.->|"codes A B C D E TR"| DC
  classDef sys fill:#1B4FD8,color:#fff,stroke:#0B1628
  classDef ext fill:#EEF2FA,stroke:#8FA3BE,color:#0B1628
  classDef p fill:#fff,stroke:#0B1628,color:#0B1628
```

## 2. Containers
Source: `diagrams/2-containers.mmd`. Shared packages: `packages/contracts` (Zod, OpenAPI), `packages/domain` (rules),
`packages/importer` (xlsx), `packages/ui`.

```mermaid
flowchart TB
  U["Browser"]
  subgraph RUN["Runtime (Azure Container Apps, or one VM with Docker Compose + Caddy)"]
    WEB["web — apps/web<br/>Next.js standalone server<br/>/api/* route handler forwards to the api"]
    API["api — apps/api (dist/main.js)<br/>NestJS modular monolith<br/>REST + OpenAPI, internal ingress only"]
    WRK["worker — same image (dist/worker.js)<br/>pg-boss handlers: SharePoint poll, log sync<br/>exactly one replica"]
    MIG["migrate job — same image<br/>prisma migrate deploy, pg-boss migrate"]
  end
  PG[("PostgreSQL 16<br/>data + pg-boss queue (schema pgboss)<br/>RLS on every table")]
  ST[("File storage — StoragePort<br/>Azure Blob container or local disk")]
  GR["Microsoft Graph + login.microsoftonline.com<br/>outbound HTTPS, only when SHAREPOINT_ENABLED=true"]:::ext
  U -->|"HTTPS, same origin"| WEB
  WEB -->|"HTTP inside the environment"| API
  API -->|"login innovo_api"| PG
  WRK -->|"login innovo_worker"| PG
  MIG -->|"login innovo_migrator"| PG
  API --> ST
  WRK --> ST
  WRK -->|SourceFilesPort| GR
  API -.->|"admin: SharePoint status, sign-in, poll now"| GR
  classDef ext fill:#EEF2FA,stroke:#8FA3BE,color:#0B1628
```

## 3. Modules (bounded contexts) and allowed dependencies
Arrows are the **only** allowed cross-module dependencies (via `index.ts`). Anything else fails `pnpm arch:check`.

Source: `diagrams/3-modules.mmd`.

```mermaid
flowchart LR
  ID["identity<br/>users, roles, sessions, RBAC"]
  PR["projects<br/>header, review days, code lists,<br/>locations, photo"]
  SC["subcontractors<br/>names from the logs"]
  SU["submittals<br/>SD, MS, AB rows, revisions,<br/>corrections, comments"]
  FI["files<br/>attachments, stored files,<br/>StoragePort"]
  IS["issues<br/>concerns, impact log<br/>(company-wide)"]
  LE["lessons<br/>lessons learned<br/>(company-wide)"]
  ID_B["ideas<br/>ideas board: votes,<br/>comments (company-wide)"]
  RE["reporting<br/>KPIs, progress,<br/>month-end snapshots, exports"]
  IM["importing<br/>source files, sync runs, holds,<br/>mapping profiles, legacy path"]
  SPI["integrations/sharepoint<br/>SourceFilesPort:<br/>Graph and upload adapters"]
  PA["project-admin<br/>project delete<br/>(purge ports, one transaction)"]
  PR --> FI
  SU --> PR
  SU --> FI
  SC --> PR
  SC --> SU
  RE --> SU
  RE --> PR
  RE --> SC
  RE --> IM
  RE --> IS
  IS --> SU
  IM --> SU
  IM --> PR
  IM --> SPI
  IM --> FI
  SPI --> FI
  PA --> PR
  PA --> IM
  PA --> SU
  PA --> RE
  PA --> IS
  PA --> LE
  PA --> FI
  SPI -. "SourceFileChanged" .-> IM
  IM -. "LogSynced" .-> RE
  SU -. "CorrectionApplied" .-> RE
  ID -. "every module may use identity" .- SU
```

**Enforced** by `apps/api/arch-rules.cjs` (`ALLOWED`, ADR-0014); updated 2026-11-17 (B1, B2: `lessons`), 2026-11-19 (`project-admin`), 2026-11-23 (`projects` → `files`: the project photo bytes, D43, ADR-0016), 2026-12-15 (`ideas`, ADR-0021; `issues` → `submittals`, ADR-0017 A2). A solid arrow
A → B = A imports B's `index.ts`. A dashed event arrow A -.-> B = B subscribes to A's event, so **B imports A's `index.ts`**
(the publisher owns the event definition). Every module may also import `identity`.

| Module | May import (index.ts only) |
|---|---|
| identity | — |
| projects | files, identity |
| subcontractors | projects, submittals, identity |
| files | identity |
| submittals | projects, files, identity |
| issues | submittals, identity (company-wide, D46 / ADR-0017) |
| lessons | identity (company-wide, D46 / ADR-0017) |
| ideas | identity (company-wide, ADR-0021) |
| integrations/sharepoint | files, identity |
| importing | submittals, projects, integrations/sharepoint, files, identity |
| reporting | submittals, projects, subcontractors, importing, issues, identity |
| project-admin | projects, importing, submittals, reporting, issues, lessons, files, identity |

| Module | Owns | Public API (index.ts) examples |
|---|---|---|
| identity | admin-managed local users (allowed e-mail domain, random first password, reset, disable), roles, permissions — no SSO (ADR-0013) | `CurrentUser`, `RequirePermission()` |
| projects | project (code from cell C4, or admin-created active — ADR-0011 A3 review; name, client, consultant, main contractor), review days Rev 0 / resubmission, per-project code lists (disciplines, categories + groups, material items, status codes → KPI category, locations), the **project photo** (D43, ADR-0016: admins upload, re-encoded to WebP banner + thumb by `sharp`, bytes behind files' `StoragePort`, table `project_images`) | `getProjectConfig(projectId)`, `findProjectByCode(code)` |
| subcontractors | subcontractor names as they appear in the logs' Subcontractor column (filter values); the names an **admin merged by hand** (`subcontractor_aliases`, company-wide, `subcontractors:merge`, ADR-0015 A2). `projects` reads that table into the rule settings (`ProjectSettings.subcontractorAliases`), so the rules apply a merge everywhere | `listSubcontractors(projectId)` |
| submittals | submittal rows of both log types and both sources (unified, legacy; row-shaped revisions), **Technical Manager corrections** (field overrides, audit, conflict review list — ADR-0012), app-only comments; history of a submittal (who had it, what each file changed: `submittal_changes`, ADR-0024); no row or revision creation | `upsertLogRows`, `markRemoved`, `retireLegacyRows`, `reconcileCorrections`, `correctField`, `resolveConflict`, `addComment` |
| files | attachments (app-only), uploaded log files, signed upload/download URLs | `createUploadUrl()` |
| issues | area-of-concern, impact log, **managed in the app** (no Excel import, Q10), **company-wide** (D46, ADR-0017); an issue may name one or more projects (ADR-0017 A1) and the submittals it affects (A2); open and closed issues per category of a sheet (ADR-0023) | `ProjectIssues.namingProject(projectId)` |
| lessons | lessons learned (product owner D17), **company-wide** — no project link (D46, ADR-0017); title, date, description, recommendation, author; management review (ADR-0022): everyone except viewers writes (`lessons:write`), admins approve (`lessons:approve`), everyone with `projects:read` reads the approved ones | (HTTP only) |
| ideas | the Ideas board (ADR-0021), **company-wide** — title, description, category, status with a note, flat comments, one vote per user; everyone except viewers writes (`ideas:write`), admins set the status (`ideas:review`), everyone with `projects:read` reads | (HTTP only) |
| reporting | KPI and monthly-progress read models (calculation delegated to `@innovo/domain`, the single source of truth), portfolio + project scope, frozen month-end snapshots and the written month-end report with its automatic draft and freeze (ADR-0010, A4), exports (Excel, and the branded PDF drawn in `infrastructure/pdf`, ADR-0025) | `getKpis(scope, filters, asOf)` |
| importing | source files, sync runs (sync log), row warnings, rejected files, held runs, mapping profiles (unified + legacy); runs the pipeline of §6 and the transitional legacy path (§6, ADR-0011) | `syncFile(sourceFileRef)`, `importLegacyFile(...)`, `listSyncRuns()` |
| integrations/sharepoint | `SourceFilesPort` and its two adapters (Microsoft Graph, manual upload), watched folders, delta tokens, Graph credentials; polling job | `SourceFilesPort`, `registerUpload(file)` |
| project-admin | admin project delete (2026-11-19): preview counts, then ONE purge transaction (`app.purge`; issues and lessons are company-wide: their parts only clear the hidden project link, ADR-0017) calling each owning module's purge port (`SubmittalsProjectPurge`, `ReportingProjectPurge`, `IssuesProjectPurge`, `LessonsProjectPurge`, `ImportingProjectPurge` incl. `isSyncRunning`, `ProjectRemoval`), the `project.deleted` audit entry; stored bytes removed after the commit (best effort). Owns no tables | (HTTP only; a leaf) |

`integrations/sharepoint` (ADR-0009) follows the same four layers. The Microsoft Graph client is a cloud SDK, so it
lives **only** in `integrations/sharepoint/infrastructure/graph-source-files.adapter.ts` (CONTRIBUTING.md §2b, ADR-0002); nothing
outside that folder imports it. `SourceFilesPort` is plain TypeScript (list changed files of a watched folder since a delta token,
download one file, report its eTag and last-modified time), so `importing` never knows where a file came from. The manual-upload
adapter implements the same port over files stored through `StoragePort`.

## 4. Layering inside every module
Source: `diagrams/4-layers.mmd`.

```mermaid
flowchart TB
  H["http/<br/>controllers, DTO mapping<br/>(no business logic)"]
  A["application/<br/>use cases + ports (interfaces)"]
  D["domain/<br/>entities, value objects, rules<br/>pure TypeScript"]
  I["infrastructure/<br/>Prisma repositories, storage and Graph adapters<br/>(implements ports)"]
  X["index.ts<br/>public API of the module"]
  OTHER["other modules"]
  H --> A --> D
  I --> A
  I --> D
  X --> A
  OTHER -->|only via| X
  style D fill:#12A060,color:#fff
  style X fill:#1B4FD8,color:#fff
```

Example — `submittals` module:
```
modules/submittals/
  domain/submittal.ts            # aggregate root: revisions of one Ref. No., invariants
  domain/errors.ts               # lifecycle and status rules come from @innovo/domain (diagram 9)
  application/upsert-log-rows.use-case.ts
  application/correct-field.use-case.ts               # TM only (submittal:correct); refused when ALLOW_LOG_EDITS=false
  application/reconcile-corrections.use-case.ts       # called by importing inside the sync transaction
  application/resolve-correction-conflict.use-case.ts
  application/ports/submittal-repository.port.ts
  infrastructure/prisma-submittal.repository.ts
  http/submittals.controller.ts
  submittals.module.ts
  index.ts
```

## 4b. Backend runtime (ADR-0014, step B1)
```
apps/api/src/
  main.ts  worker.ts        # entry points: HTTP API and pg-boss worker, one tsdown build, one image
  app.module.ts             # composition root AppModule.forRoot(config, role): platform → database → common → modules
  feature-modules.ts        # the list of bounded contexts (both processes load all of them)
  platform/                 # shared kernel: config/ clock/ events/ jobs/ actor-context/ json.ts — import via <part>/index.ts
  common/                   # HTTP layer: auth guard, rate limits, capacity guards, problem+json filter, Zod pipes, OpenAPI, health
  database/                 # Prisma client, transaction runner (RLS context), advisory locks, SQL queries, seed
  modules/<module>/         # domain/ application/ infrastructure/ http/ <module>.module.ts index.ts
```
- **Config:** every variable of `.env.example` is validated by Zod before Nest starts (`platform/config`); a bad value stops
  the process with the list of variable names. Inject `APP_CONFIG` (typed `AppConfig`); nothing else reads `process.env`.
- **Time:** inject `CLOCK`; `clock.today()` is the business date in `BUSINESS_TIME_ZONE` (default Asia/Dubai) and is the
  report date passed to `@innovo/domain`.
- **Domain events** (in-process, after commit, failures isolated; see ADR-0014 for the cross-process rule):

| Event | Publisher | Subscribers (planned) |
|---|---|---|
| `integrations/sharepoint.SourceFileChanged` | integrations/sharepoint | importing (starts a sync job) |
| `importing.LogSynced` | importing | reporting (refresh read models) |
| `importing.SyncFailed`, `importing.SyncHeld` | importing | none (D62: failed and held syncs are read from the sync runs by `GET /imports/attention`) |
| `submittals.CorrectionApplied` | submittals | reporting |
| `submittals.CorrectionConflictRaised` | submittals | none (the conflict review list shows them) |
| `reporting.MonthClosed` | reporting | none yet |

- **Jobs:** `defineJob('<module>.<kebab-name>', { concurrency })`, handlers and cron schedules registered in `onModuleInit`
  through `JOB_REGISTRY`, sent through `JOB_QUEUE`. The API only sends; the worker consumes. One sync at a time per file =
  `concurrency: 'one-active'` + `key: sourceFileId`. Queue tables: schema `JOBS_SCHEMA` (default `pgboss`), created by pg-boss.
  Cron times are in `BUSINESS_TIME_ZONE`. Jobs as built in B2:

| Job (queue) | Owner | Trigger | Concurrency | Does |
|---|---|---|---|---|
| `integrations/sharepoint.poll` | integrations/sharepoint | cron every `SHAREPOINT_POLL_MINUTES` (only when `SHAREPOINT_ENABLED=true`), or admin "poll now"; no retry | one waiting, one active | Graph delta of the SD, MS and AB folders, eTag compare → `SourceFileChanged` per new file version |
| `importing.sync-file` | importing | sent by the `SourceFileChanged` handler (SharePoint and manual upload) | one active per source file (key) | the pipeline of §6: download → importer → domain → upsert → `LogSynced` / `SyncFailed` / `SyncHeld` |
| `reporting.month-end` | reporting | cron every six hours (idempotent) | one waiting, one active | drafts the month that ended for every active project; freezes drafts nobody confirmed within five days (ADR-0010 A4) |

- **SharePoint admin endpoints** (integrations/sharepoint, ADR-0008; permission `users:manage` = admin role; not in the web
  app's contract set yet, no screen; never return a token or secret):

| Endpoint | Does |
|---|---|
| `GET /api/integrations/sharepoint` | status: enabled, auth mode, device-code sign-in state, watched folders (SD, MS, AB), last poll time |
| `POST /api/integrations/sharepoint/sign-in` (201) | `delegated` mode: starts the device-code sign-in and returns the user code + verification URL; the refresh token is stored encrypted with `SHAREPOINT_TOKEN_KEY` |
| `POST /api/integrations/sharepoint/poll` (202) | enqueues `integrations/sharepoint.poll` now (a poll already waiting absorbs it); refused while `SHAREPOINT_ENABLED=false` |

- **E-mail:** none. The app sends no e-mail and has no SMTP client, setting or `notifications` module (D62, removed 2026-11-25).
  The former notices are read live by admins: failed and held syncs on `GET /imports/attention` (`failedSyncs`,
  `waitingSyncs`), ended months not closed on `GET /months/awaiting-close` (reporting); overdue stays on the dashboard and
  register. No reminder jobs.
- **Tests:** `AppModule.forRoot(config, role, { jobsDriver: 'in-memory', clock })` boots the whole app without PostgreSQL
  (Prisma stubbed); integration tests against PostgreSQL use Testcontainers (`vitest.int.config.ts`).

## 5. Data model v2 (logical)
Logical model: `diagrams/11-data-model-v2.mmd`. The physical schema (every model, key fields, relations, views,
row-level security and locks) is drawn in `architecture/data-model.md` from `apps/api/prisma/schema.prisma`.

```mermaid
erDiagram
  PROJECT ||--o{ SOURCE_FILE : "SD, MS, AB log files"
  PROJECT ||--o{ SUBMITTAL_ROW : has
  PROJECT ||--o{ LOCATION_VALUE : "location lists"
  SOURCE_FILE ||--o{ SYNC_RUN : "each import"
  SYNC_RUN ||--o{ ROW_WARNING : reports
  SUBMITTAL_ROW }o--|| LOG_TYPE : "SD, MS or AB"
  SUBMITTAL_ROW }o--o| CATEGORY : "SD category"
  SUBMITTAL_ROW }o--o| MATERIAL_ITEM : "MS item"
  MATERIAL_ITEM }o--|| CATEGORY : belongs
  CATEGORY }o--|| CATEGORY_GROUP : "0..5 groups"
  CATEGORY }o--|| DISCIPLINE : default
  SUBMITTAL_ROW }o--o| STATUS_CODE : "consultant code"
  SUBMITTAL_ROW ||--o{ COMMENT : "app-only"
  SUBMITTAL_ROW ||--o{ ATTACHMENT : "app-only"
  SUBMITTAL_ROW ||--o{ CORRECTION : "TM overrides (ADR-0012)"
  SOURCE_FILE ||--o{ SUBMITTAL_ROW : "rows from"
  MAPPING_PROFILE ||--o{ SOURCE_FILE : "read with"
  PROJECT ||--o{ PROJECT_MEMBER : "assigned users"
  PROJECT ||--o{ MONTH_SNAPSHOT : "frozen month-end (ADR-0010)"
  MONTH_SNAPSHOT ||--o{ MONTH_SNAPSHOT_ROW : "copy of L rows"
  PROJECT {
    string code "C4 e.g. i128"
    string name
    string client
    string consultant
    int reviewDaysRev0 "I4"
    int reviewDaysResub "I5"
    string status "pending or active (D7)"
    float rejectionTarget "default 0.10 (D3)"
  }
  MONTH_SNAPSHOT {
    string logType "SD, MS or AB"
    string month "YYYY-MM"
    int version "append-only"
    string trigger "CLOSE RECLOSE (admin only)"
    string reason "required for RECLOSE"
    datetime closedAt
    json kpis "KPIs, breakdowns, monthly progress"
  }
  SUBMITTAL_ROW {
    string refNo
    string rev
    string revisionState "L S X (computed)"
    string status "A B C D E TR UR NS (computed)"
    date plannedDate
    date submittedAt
    date returnedAt
    json customFields "extra project columns"
    string source "UNIFIED or LEGACY (ADR-0011)"
    datetime retiredAt "legacy rows after the switch"
    int overdueDays "Excel as read; legacy: calculated"
    string overdueSource "EXCEL or CALCULATED"
  }
  CORRECTION {
    string field "Input column, not Ref. No. / Rev."
    string excelValue
    string correctedValue
    string reason "required"
    string status "ACTIVE CONFLICT RESOLVED WITHDRAWN"
    string createdBy "Technical Manager"
    datetime createdAt
  }
  MAPPING_PROFILE {
    string kind "unified or legacy"
    string templateVersion "unified e.g. v1"
    string projectCode "legacy only"
  }
  SOURCE_FILE {
    string sharepointItemId
    string eTag
    string templateVersion
    string origin "SHAREPOINT UPLOAD LEGACY_UPLOAD"
  }
```

Key decisions:
- **Multi-project everywhere.** Every table carries `projectId` + audit columns (`createdBy`, `updatedAt`). A PROJECT is created
  or found by its **Project Code (cell C4)**, never by the file name; it has one unified SD, one MS and one AB (As Built, ADR-0015) SOURCE_FILE (confirmed,
  Q3; AB added 20 Nov 2026, D41), plus any number of transitional legacy files (ADR-0011).
- **Row-shaped `SUBMITTAL_ROW`**: one Excel log row = one revision of one Submittal Ref. No., with `logType` SD | MS | AB (As Built = the SD template, ADR-0015). Identity for
  the idempotent upsert is **(projectId, logType, refNo, rev)**; when the same Ref.+Rev. appears twice in a file, Date Submitted and
  row order are added to the key and a row warning is raised (ADR-0007 §7). Rows that disappear from the file get `removedAt`
  (soft), they are not deleted. **Legacy rows** (ADR-0011) carry `source = LEGACY` and their source file in the key; after the
  confirmed switch to the unified file they get `retiredAt` (read-only history, out of KPIs and the default register).
- **Computed, never trusted from Excel:** revision state L/S/X, Status (A B C D E TR UR NS), discipline/group, due date, days under
  review and submission delay come from `packages/domain`. L/S/X, Status, discipline and group depend only on the file, so the sync
  stores them as read-model columns (rebuilt from the effective values on every sync and after every correction, never edited by
  hand) for filtering and indexes. Values that
  depend on today (due date status, days under review, submission delay) are computed at query time.
- **One exception: `overdueDays` is stored as read from the Excel** "Overdue Days" column (product owner, 2026-10-20; ADR-0007 §4).
  SOURCE_FILE stores the file's last-modified time so every Overdue figure can show "as of the file saved at …". Legacy rows
  have no Overdue Days: theirs is calculated by `packages/domain` and flagged (`overdueSource = CALCULATED`).
- **CORRECTION** (ADR-0012): field-level override of a row's Excel value (field, Excel value, corrected value, reason, who,
  when, status ACTIVE / CONFLICT / RESOLVED / WITHDRAWN), append-only and audited. The stored row keeps the Excel values; reads
  and rules use the **effective** values (corrections applied), so KPIs, exports and snapshots include them.
- **Code lists are per project data**, read from the file's `Lists` sheet (seeded from `docs/data/reference/*-lists.csv`):
  disciplines (8), categories (46, SD) with group and default discipline, material items (191, MS), status codes with their
  KPI category, and location values. Locations are **SD-template only** (SD and AB; 3 lines: Phase/Package/Cluster, Building/Block, Zone/Part/Level,
  from the SD Lists sheet); the MS log has no location columns.
- **Custom fields:** unknown extra columns are kept per row as `customFields` (JSON key/value) and shown in the register.
- **App-only data** (COMMENT, ATTACHMENT) hangs off the row and survives re-syncs; it is never written back to Excel.
- Live monthly progress is derived from row dates (§5b). **Frozen month-end snapshots** are stored separately
  (`MONTH_SNAPSHOT` + `MONTH_SNAPSHOT_ROW`, versioned, read-only — ADR-0010, §6b), replacing the old `KPI_SNAPSHOT` table.
- A PROJECT is created either by an **admin** (`POST /api/projects`: code with the C4 rules, name, optional review days and
  rejection target; created **active**, ADR-0011 A3 review, decided 2026-11-18; a later unified file with that code syncs into
  it) or from an unknown Project Code in a unified file, which makes it **pending** (admins only, out of the portfolio) until an admin
  approves it and assigns users (product owner D7); PROJECT also holds `rejectionTarget` (default 0.10, D3).

## 5b. Shared domain package (`packages/domain`, ADR-0005 as amended 2026-10-20)
Pure TypeScript, no dependencies. Used by `packages/importer`, `packages/contracts` (types only), the mock API and, later, the
backend modules. Content for the unified templates (implemented in step F2, 2026-11-04; the i128 rules are removed):
- **Types:** `ProjectSettings` (review days Rev 0 / resubmission, status codes → KPI category, disciplines, categories + groups,
  material items, locations), `Project`, `LogType` (`SD | MS | AB`) with its template family `templateKindOf` (AB → SD; SD-only rules ask
  `usesShopDrawingTemplate` / `hasLocations`, never `logType === 'SD'` — ADR-0015), `SubmittalRow`, `RevisionState` (`L | S | X`), `Status`,
  `KpiSummary`, `MonthlyProgress`, `RowWarning`.
- **Rules** (docs/05 §4): `normaliseConsultantCode` (trim, upper-case, 1→A 2→B 3→C 4→E, "Code n"), `revisionStateOf` (TR → X,
  higher Rev. of the same Ref. No. → S, else L), `combineDrawingRows` (legacy SD: drawing rows → one submittal record per
  Ref. + Rev., worst status, earliest submitted, latest returned when all returned, sheets = drawings — ADR-0011 A2), `statusOf` (code, else UR when submitted, else NS when planned),
  `reviewPeriodOf` (Rev 0/blank → Rev 0 days, else resubmission days), `dueDateOf`, `daysUnderReview`, `submissionDelay`,
  `disciplineOf` / `groupOf` (unknown → `?` + warning), `clearCopyReminder` (SD), `computeKpis`, `computeMonthlyProgress`,
  `rowKeyOf` / `assignRowKeys` (ADR-0007 §7 identity; legacy rows add the source file), `applyCorrections` /
  `reconcileCorrections` (ADR-0012), `calculatedOverdueDays` (legacy rows, ADR-0011), `evaluateRows` (every calculated
  column for a report date), `matchesFilter` (dashboard filters incl. D5), `computePortfolioKpis`,
  `computeSubcontractorKpis`, `subcontractorKey` / `subcontractorDirectory` / `computeSubcontractorProfile` (D42: one
  subcontractor across projects = same name after removing case, spaces and punctuation; ADR-0015),
  `computeSubcontractorPerformance` (first-time approval, rounds, target, place with a minimum sample) and
  `subcontractorLogPart` / `combineSubcontractorLogs` (their logs side by side, never summed) — docs/05 §15,
  `planSubcontractorMerge` / `subcontractorIdentities` (names merged by hand, one step deep — ADR-0015 A2),
  `buildMonthEndSnapshot` and `combineSnapshots` (closed-month portfolio = sum of the project snapshots of one log type,
  rates recomputed).
- **Rates** are `number | null`: a zero base gives `null` (shown as "–", docs/05 §10.9), also for the cumulative approval %.
- **Inputs:** every rule receives the project settings and `today` (the report date) as parameters, so tests can pin
  2026-10-19 and project values are never constants (ESLint rule in the package).
- **Seed data:** unified v1 default code lists and a sample project for the mock and tests only.

Definitions (docs/05 §5):
- **KPIs count only latest rows (`L`)**: Total = L rows; Approved = A + B; Under review = UR; Revise / Rejected = C + D;
  Overdue = Excel Overdue Days > 0; Late vs plan = NS with submission delay > 0; Approval rate = Approved ÷ Total, NS and E included (confirmed, Q8).
  Retired legacy rows and soft-removed rows are never counted.
- **Status distribution** (chart) shows A, B, C, D, E, TR, UR, NS; **status by group** counts L rows by Group with columns A B C D E TR UR NS.
- **Rejection rate** = Revise / Rejected ÷ the Approval-rate denominator, vs the project's `rejectionTarget` (reference line, D3).
  **Breakdowns:** discipline, group / category, **subcontractor** (total, approved, UR, revise / rejected, overdue — D2),
  **Location 2 – Building / Block** (SD only — D4), **packages** = Location 1, one project and one log, the blank ones as one
  group so they add up to the project (`computePackageKpis`, ADR-0023). **Date-range filter:** Date Submitted, NS rows on Planned date (D5).
- **Rates** (D11 as narrowed by R7, docs/05 §10.9 / §11, also at the contract level): **summary** results of `computeKpis` carry
  a rate next to every count — base = Total latest rows,
  except Overdue (÷ rows with the consultant: Date Submitted, no Date Returned) and Late vs plan (÷ NS rows); breakdown bars
  use their own total; monthly progress keeps counts per month plus the cumulative approval %. **Detailed** results (register,
  subcontractor table, progress table, sync status, issues, closed-month detail) carry counts and raw values as in Excel, plus only
  the rates the template shows itself (approval rate, cumulative approval %). The UI only formats.
- **Monthly progress follows the template, not the L-only rule:** for the 12 months ending in the report month, Submitted = rows
  (all revisions) with Date Submitted in the month; Approved = rows with status A or B and Date Returned in the month;
  Cumulative approval % = running Σ approved ÷ running Σ submitted inside the 12-month window.
- **One log type per view** (D40, ADR-0015): every KPI, register, progress, subcontractor, export and snapshot query is for
  exactly one log type (SD, MS or AB; default SD); there is no combined SD + MS + AB figure anywhere.
- **Portfolio view** = the same rules over the rows of all selected projects (one log type); each row uses its own project's review days, and
  rates are recomputed from the summed counts (never an average of project rates).
- Rates are unrounded fractions (the UI formats them); dates are ISO `YYYY-MM-DD` strings; business dates are never timestamps.
- Acceptance: the MS template sample (51 rows, report date 2026-10-19, review days 14/14) must give exactly
  `docs/data/fixtures/ms-sample-expected.json`; the SD synthetic fixture gives `docs/data/fixtures/sd-synthetic-expected.json`.

## 6. Log sync pipeline (SharePoint + manual upload, ADR-0008)
Source: `diagrams/10-sharepoint-sync.mmd`; sequence diagrams of every flow: `architecture/data-flow.md`.

```mermaid
flowchart LR
  SP[("SharePoint<br/>Shop Drawings, Materials<br/>and As Built folders")]
  UP["Manual upload<br/>(fallback)"]
  LEG["Legacy log upload<br/>(admin, transitional, ADR-0011)<br/>project + log type + legacy profile"]
  subgraph APP["Submittals platform (worker and api)"]
    POLL["Poll every SHAREPOINT_POLL_MINUTES<br/>Graph delta + eTag"]
    DL["Download changed file"]
    PARSE["Parse workbook<br/>find columns by header<br/>(unified v1 or legacy profile)"]
    VAL{"Required columns<br/>& project code OK?"}
    CALC["Recalculate rules<br/>L/S/X · Status · Delay<br/>(legacy: Overdue calculated)<br/>packages/domain"]
    DIFF["Diff vs current data<br/>added / changed / removed"]
    HOLD{"Hold?<br/>many removed · empty file ·<br/>too many skipped · LEGACY_SWITCH"}
    WAIT["Held run: NEEDS_CONFIRMATION<br/>last good data stays live<br/>confirm / reject"]
    SAVE["Upsert rows<br/>(project, type, ref, rev)<br/>retire legacy rows on switch"]
    REC["Reconcile TM corrections<br/>match → resolved<br/>Excel changed → conflict"]
    KPI["Refresh KPIs"]
    LOG["Sync log<br/>+ row warnings"]
    REJ["Reject file<br/>keep last good data<br/>shown under Needs your attention"]
  end
  AUTH["Login mode<br/>dev: your account (delegated)<br/>prod: app registration (Sites.Selected)"]
  SP --> POLL --> DL --> PARSE --> VAL
  UP --> PARSE
  LEG --> PARSE
  VAL -->|yes| CALC --> DIFF --> HOLD
  HOLD -->|no| SAVE
  HOLD -->|yes| WAIT
  WAIT -->|confirmed| SAVE
  WAIT -->|rejected| LOG
  SAVE --> REC --> KPI --> LOG
  VAL -->|no| REJ --> LOG
  AUTH -.-> POLL
```

1. **Detect** — a pg-boss job in the worker polls each watched folder (SD, MS and AB folders) every
   `SHAREPOINT_POLL_MINUTES` (default 5) with the Graph **delta** query and compares eTags (`integrations/sharepoint`).
   A manual upload enters the same pipeline from step 3 (manual-upload adapter of `SourceFilesPort`).
2. **Download** only changed files; emit `SourceFileChanged { sourceFileRef, logType, eTag, lastModifiedAt }`.
3. **Parse** in `packages/importer` (pure): read the header cells (C3–C6, I3–I5), find columns by header text using the mapping
   profile (below), read rows from row 10 where Submittal Ref. No. is filled, and read the `Lists` sheet.
4. **Validate** — required columns present and Project Code filled; otherwise the **file is rejected**, the last good data stays
   live and the sync log says why. The template placeholder code `iXXX` is only a file warning (ADR-0007 C1). Rows missing
   mandatory fields (confirmed, Q4) are skipped and listed in the import report.
5. **Recompute** with `packages/domain` (L/S/X, Status, discipline/group, …); Overdue Days is taken as read.
6. **Diff** against the stored rows of that project + log type (added / changed / removed) and **upsert** in one transaction
   through the `submittals` use cases (idempotent on the ADR-0007 §7 key). Normally no user confirmation: the Excel is the master.
   **Exception — sync holds** (ADR-0008 A1, accepted by the product owner 2026-10-20): when the diff would soft-remove more than
   20% of the records (`MANY_ROWS_REMOVED`), an empty file would remove all of them (`EMPTY_FILE_WOULD_REMOVE_ALL`), or more than
   25% of the rows were skipped (`TOO_MANY_SKIPPED`), nothing is applied: the run waits in `NEEDS_CONFIRMATION` with the last
   good data still live, until a user confirms or rejects it on the sync status screen. A fourth hold, `LEGACY_SWITCH`
   (ADR-0008 A3, ADR-0011), applies to the first unified sync of a project + log type that still has legacy rows: it shows how
   many legacy rows will be retired; it is confirmed with `legacy:switch` (admin role).
   In the same transaction `submittals` **reconciles Technical Manager corrections** (ADR-0012): Excel now equals the
   correction → auto-resolved; Excel unchanged → still active; Excel changed the field to another value → **conflict** in the
   TM's review list (the correction stays effective until the TM keeps it or accepts Excel).
7. **Refresh KPIs** (`LogSynced` event → `reporting` invalidates its read models) and **write a sync run** (file, eTag/version,
   template version, rows added/changed/removed, warnings, holds, corrections resolved / in conflict, errors). A failed or
   held run shows under the Import page's "Needs your attention" (D62, no e-mail); new conflicts appear in the Technical
   Manager's conflict review list.

### Transitional legacy path (ADR-0011)
Until a project switches to the unified files, an admin (`legacy:import`) uploads its **old-format logs** manually (never from SharePoint),
choosing project, log type and a **legacy mapping profile** (ADR-0007 C2: per project + log type + source format, header
positions, aliases, value maps for status / discipline / category / location, MEP exclusion). Several files per project + log type
are allowed. The upload runs steps 3–7 above with that profile: SD drawing rows are combined into one submittal per Ref. + Rev.
(Q11, ADR-0011 A2), all revisions are imported (Q6), MEP rows are skipped
(`MEP_EXCLUDED`), Overdue is calculated and flagged, review days come from the project. When the project's unified file for that
log type first syncs, the `LEGACY_SWITCH` hold applies; after confirmation the legacy rows are retired and legacy upload for that
project + log type is refused. No snapshot backfill for past months. The legacy profiles, endpoint and screen are deleted once
every project uses unified files.

### Column mapping by profile (ADR-0007)
```mermaid
flowchart TB
  P["Mapping profile<br/>unified v1 (detected by header set)<br/>or legacy profile (chosen by admin at upload)"] --> H
  H["Header row in the file<br/>(row 9 unified; per legacy profile)"] --> N["Normalise text<br/>trim · lower-case · spaces · dashes"]
  N --> M{"Matches a field in the<br/>mapping profile (incl. aliases)?"}
  M -->|yes| F["Canonical field<br/>e.g. 'Date Submitted' → submittedAt<br/>(legacy: value maps for status,<br/>discipline, category, location)"]
  M -->|no| X["Custom field for this project<br/>(kept, shown in register)"]
  F --> R{"All required fields found?"}
  R -->|yes| OK["Import rows<br/>(legacy: MEP rows skipped)"]
  R -->|no| ERR["Stop this file<br/>'Column Date Submitted not found'"]
```

Source: `diagrams/12-column-mapping.mmd`. A **mapping profile** is data: `kind: unified` one per template version (`unified-v1`
first), `kind: legacy` one per project + log type + old format (ADR-0007 C2). A profile holds the
header-cell positions, and per canonical field its accepted header names (aliases), whether it is required, and its type. Headers
in row 9 are normalised (trim, lower-case, collapse spaces, "–" = "-") and matched to the profile; unknown headers become custom
fields; a missing required field stops that file. v1 is detected by its header set (or a version cell, if one is added). Profiles
start as versioned data in `packages/importer`; an admin screen to add aliases without code changes comes later (stored per
template version in the database, `importing` module).

### Submittal lifecycle
```mermaid
stateDiagram-v2
  direction LR
  [*] --> NS: Planned date set
  NS --> UR: Date Submitted filled
  [*] --> UR: Submitted directly
  UR --> A: Consultant code A
  UR --> B: Consultant code B
  UR --> C: Code C
  UR --> D: Code D
  UR --> E: Code E
  UR --> TR: Code TR
  A --> [*]: closed
  B --> [*]: closed (clear copy if needed)
  E --> [*]: closed (info / record)
  TR --> [*]: closed, row marked X
  C --> NextRev: resubmit
  D --> NextRev: resubmit
  NextRev: New row, same Ref. No., Rev + 1
  NextRev --> UR
  note right of NextRev
    Older revision becomes S (superseded).
    Only the latest revision (L) is counted.
  end note
```

Source: `diagrams/9-submittal-lifecycle.mmd`. NS (planned) → UR (submitted) → consultant code A / B / E (closed), TR (closed,
row marked X) or C / D (resubmit as a new row with the same Ref. No. and Rev. + 1, which turns the older row into S). The app
derives this from the log rows and never runs its own workflow: no row or revision is created in the app (ADR-0012).

## 6b. Frozen month-end snapshots (ADR-0010, product owner D8)
- Owned by the backend `reporting` module; built once by `packages/domain` `buildMonthEndSnapshot(rows, settings, month)`
  from the last good data (held runs excluded), per **project + log type + month**, versioned and append-only.
- Contents: KPI summary (report date = last day of the month), breakdowns (discipline, category/group, subcontractor,
  Location 2, status), 12-month monthly progress, and a copy of every `L` row with its source file eTag / last-saved time.
  Values are the **effective** ones (TM corrections applied, each corrected field also keeps its Excel value), legacy rows of
  projects not yet switched are included, retired rows are not (ADR-0010 A3). The closed-month detail shows counts as in Excel;
  percentages only in its summary tiles (R7).
- **Closing** (ADR-0010 A4): the month-end job drafts the month that ended; an admin (`snapshot:close`) confirms it, or it is
  frozen automatically after five days → `MonthClosed` event per log. The written report (notes, the month's issues, checklist)
  is frozen in the same transaction. Re-close `snapshot:reclose` (admin, reason required). No update or delete path. Admins see every ended month that is still open under "Needs your attention"
  (`GET /months/awaiting-close`, D62; no e-mail).
- **Reading:** Progress and month-to-month comparisons read the newest version of each closed month; the current month is
  **"live"** and ended months not yet closed are **"not closed"** (both computed live). Exports (Excel via the importer's workbook export, PDF) are generated from the stored snapshot.
- Demo mode: the mock API stores snapshots in IndexedDB with the same contract; the admin closes months from the Progress tab.

## 7. Cross-cutting
| Concern | Approach |
|---|---|
| Auth | Local accounts only (ADR-0013): admin creates users (e-mail must end with `ALLOWED_EMAIL_DOMAIN`, default innovogroup.com), server-generated random password shown once, argon2 hash, change at first login, admin reset, lockout after 5 failures → session in httpOnly cookie; RBAC guard per route. No SSO adapter |
| Database security | Least-privilege logins (`innovo_migrator` DDL; `innovo_api` / `innovo_worker` DML only through the group `innovo_app`; no BYPASSRLS) and ENABLE + FORCE row-level security on every table; the actor (`app.user_id`, `app.user_role`) is set on every transaction; admin rights come from `app_private.principals`; SYSTEM only for the worker and the migrator (ADR-0019, `architecture/data-model.md` §6) |
| Validation | Zod contracts at the edge (web forms + API) — same schema both sides |
| Errors | Typed domain errors → one Nest exception filter → RFC 7807 problem+json |
| Logging/tracing | pino structured JSON logs (secrets and, in production, e-mail addresses redacted); `x-request-id` propagated web → API and shown as the reference on the error page; Azure Log Analytics + Container Apps metrics and alert rules (no OpenTelemetry SDK) |
| Config | 12-factor env vars validated with Zod at startup (table below; `.env.example` documents each one) |
| Log corrections | Excel is master (Q9). Only the Technical Manager (`submittal:correct`, not admin) corrects Input fields as audited overrides with a reason (ADR-0012); no row or revision creation. `ALLOW_LOG_EDITS` (default `true`) is a deployment kill switch: when `false` the API refuses correction writes with 403 `LOG_EDITS_DISABLED`; it is returned in `/app-config`, so the UI hides the controls. App-only comments and attachments are always allowed |
| Images | Project photos (D43, ADR-0016) are decoded and re-encoded in the API process by **`sharp`** (libvips; prebuilt platform binaries installed by pnpm as optional `@img/sharp-*` packages, no build step, no network at runtime). Upload type from magic bytes only (JPEG / PNG / WebP), ≤ 5 MB, ≤ 50 MP (decompression-bomb guard); output is new WebP without metadata. The Linux image needs the binary of its libc (glibc `linux-x64` or musl `linuxmusl-x64`), installed when `pnpm install` runs inside the image build |
| External systems | Microsoft Graph only inside `integrations/sharepoint/infrastructure` (CONTRIBUTING.md §2b); a closed on-prem server without outbound HTTPS runs with `SHAREPOINT_ENABLED=false` and manual upload |
| Performance | Paginated register API (page size ≤ 200); the rows of one log are evaluated by `packages/domain` per request; materialized KPI views (read through `v_kpi_*`) feed the project-list figures and are refreshed after each sync; capacity guards on heavy portfolio reads and on the connection pool (503 `SERVICE_BUSY`, `architecture/security.md` §8); a version-stamped cache of evaluated log views is planned (ADR-0020) |
| i18n | English only (ADR-0004); UI strings in `apps/web/src/shared/i18n/messages.ts`; logical CSS properties still preferred |
| Deployment | **Azure** (D58, ADR-0018): Container Apps `web` (external HTTPS, forwards `/api/*` to the api by name), `api` (internal ingress), `worker` (1 replica), Job `migrate`; PostgreSQL Flexible Server 16 (private access); Blob container `submittals`. Images `ghcr.io/<owner>/innovo-submittals-{api,web}` from `release.yml`, rolled out by `deploy-azure.yml` (OIDC, approval). Single-VM fallback: `docker-compose.prod.yml` + Caddy (ADR-0002). See `infra/azure/README.md`, `ops/runbook.md` |
| Background jobs | pg-boss (queue in PostgreSQL, schema `JOBS_SCHEMA`, migrated by the migrate job) behind the `JobQueue` / `JobRegistry` ports (ADR-0014); the worker process (same image, `dist/worker.js`) consumes — SharePoint poll, log sync (one job per changed file, one at a time per file); no reminder jobs (D62: notices are shown in the app) |

Backend environment variables (final names, validated by `apps/api/src/platform/config`; `.env.example` documents each one
and a test keeps both in sync, ADR-0014). Required: `DATABASE_URL`, `SESSION_SECRET`; everything else has a default.

| Variable | Values / default | Purpose |
|---|---|---|
| `NODE_ENV` | `development` \| `test` \| `production` | production refuses placeholder secrets and insecure cookies |
| `PORT`, `LOG_LEVEL`, `API_DOCS_ENABLED`, `TRUST_PROXY` | `4000`, `info`, `true`, `false` | HTTP port, pino level, /api/docs, behind a reverse proxy |
| `ALLOWED_ORIGINS` | comma list (default empty = own host) | browser origins allowed on write routes (docs/api/conventions §7b) |
| `BUSINESS_TIME_ZONE` | IANA zone, default `Asia/Dubai` | business "today" (report date) and month ends |
| `FIXED_TODAY` | `YYYY-MM-DD`, unset by default; refused in production | **tests only** (live contract suite): pins `clock.today()` (report date, month logic); `clock.now()` stays real |
| `DATABASE_URL`, `JOBS_SCHEMA` | required; `pgboss` | PostgreSQL; schema of the pg-boss queue in the same database |
| `DATABASE_POOL_MAX`, `DATABASE_POOL_WAIT_MS` | `20`; `5000` | connections per process; wait for a free connection before 503 `SERVICE_BUSY` (connection budget in `docs/ops/db-roles.sql`) |
| `JOBS_POOL_MAX`, `JOBS_MIGRATE` | per role; unset | pg-boss pool size; pg-boss schema migration (only the migrate job, ADR-0019) |
| `SHUTDOWN_GRACE_SECONDS` | `25` | SIGTERM: time to finish open requests and running jobs |
| `PORTFOLIO_MAX_CONCURRENT`, `PORTFOLIO_MAX_QUEUED`, `PORTFOLIO_QUEUE_WAIT_MS`, `PORTFOLIO_EXPORT_MAX_CONCURRENT` | `2`, `4`, `5000`, `1` | capacity guard of the heavy portfolio routes (503 `SERVICE_BUSY` + `Retry-After`) |
| `LOGIN_RATE_LIMIT_PER_IP` | `100` | password checks per client address per 15 minutes |
| `SESSION_SECRET`, `SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_HOURS`, `SESSION_COOKIE_SECURE` | ≥ 32 chars; `120`; `12`; default true in production | sessions + CSRF (ADR-0013) |
| `ALLOWED_EMAIL_DOMAIN` | default `innovogroup.com` | admin-created accounts only in this domain (ADR-0013) |
| `STORAGE_DRIVER`, `STORAGE_LOCAL_PATH`, `AZURE_STORAGE_CONNECTION_STRING`, `AZURE_STORAGE_CONTAINER`, `UPLOAD_MAX_MB` | `local` \| `azure-blob`; `./var/storage`; —; —; `50` | `StoragePort` adapter (ADR-0002) |
| `SYNC_HOLD_MANY_REMOVED_PERCENT`, `SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT` | whole percent 0–100; `20`, `25` | sync holds `MANY_ROWS_REMOVED` / `TOO_MANY_SKIPPED` (ADR-0008 A1, "more than"); `AppConfig.syncHolds` gives fractions |
| `SHAREPOINT_ENABLED` | `true` \| `false` (default `false`) | turn the Graph adapter on; manual upload always works |
| `SHAREPOINT_AUTH` | `delegated` \| `app` | `delegated` = developer sign-in via device code (development, demos); `app` = Entra ID app registration with Sites.Selected read (production), ADR-0008 |
| `SHAREPOINT_TENANT_ID`, `SHAREPOINT_CLIENT_ID` | required when enabled | Entra ID tenant and app registration (both modes) |
| `SHAREPOINT_CLIENT_SECRET` | required when `SHAREPOINT_AUTH=app` | app secret (never in git) |
| `SHAREPOINT_SITE_URL`, `SHAREPOINT_SD_FOLDER`, `SHAREPOINT_MS_FOLDER`, `SHAREPOINT_AB_FOLDER` | required when enabled (AB required in app mode in production) | site and the three watched folders (Shop Drawings, Materials, As Built) |
| `SHAREPOINT_POLL_MINUTES` | 1–1440, default `5` | interval of the `integrations/sharepoint.poll` cron |
| `SHAREPOINT_TOKEN_KEY` | ≥ 32 chars, required when `SHAREPOINT_AUTH=delegated` | encrypts the stored delegated refresh token (secret) |
| `ALLOW_LOG_EDITS` | `true` \| `false` (default `true`) | kill switch for Technical Manager corrections (ADR-0012, ADR-0009 A2) |

## 8. Scalability path
1. Today: Azure Container Apps (web, api, worker) + PostgreSQL + Blob storage; one Linux VM as the fallback.
2. Scale horizontally: API is stateless; add worker replicas for syncs/exports. Add Redis behind the existing cache/queue ports only if load requires it.
3. Move on-prem → Azure later: change env vars, run the storage copy script; no code changes.
4. If needed: extract `reporting` (read-heavy) or `importing` (CPU-heavy) into separate services — boundaries already exist, events become a message bus.

## 9. Frontend (apps/web) and demo mode
The web app was built first, on a mock API with exactly the backend's contracts (ADR-0003); the mock remains as demo
mode. `NEXT_PUBLIC_API_MODE` picks the API at build time: `mock` (default, demo) or `live` (the NestJS API).

Source: `diagrams/8-frontend-first.mmd`.

```mermaid
flowchart LR
  R["src/app<br/>routes (thin)"] --> F["src/features/&lt;name&gt;<br/>screens + typed hooks"]
  F --> S["src/shared/api<br/>ApiClient, createApiClient()<br/>TanStack Query, the only fetch site"]
  F --> SH["src/shared/*<br/>layout, project, kpi, filters, i18n"]
  F --> UI["packages/ui"]
  S -->|"NEXT_PUBLIC_API_MODE=mock: fetch /api/*"| M["src/mocks<br/>MSW service worker<br/>IndexedDB store"]
  S -->|"NEXT_PUBLIC_API_MODE=live: fetch /api/*"| PXY["src/app/api/[...path]<br/>route handler"] --> API["apps/api"]
  S -. "Zod validation" .-> C["packages/contracts"]
  M --> D["packages/domain"]
  API --> D
```

Folder layout (CONTRIBUTING.md §3; boundaries enforced by ESLint + dependency-cruiser):
```
apps/web/
  public/                 # innovo-white.svg, mockServiceWorker.js (generated: pnpm --filter @innovo/web msw:init)
  next.config.ts          # standalone output (Docker), transpilePackages, msw/browser server stub alias, devIndicators off
  .env.example            # NEXT_PUBLIC_API_MODE
  src/
    app/                  # routes only: layout.tsx (fonts, providers, shell) + one page.tsx per screen
    features/<name>/      # auth, dashboard (portfolio + project), register, progress, packages, subcontractors, import, files,
                          #   issues, lessons, ideas, projects-admin, users
      index.ts            #   the feature's public entry; routes import only this
    shared/
      api/                # ApiClient, HttpApiClient, createApiClient, ApiProvider, errors, hooks — ONLY fetch site
      i18n/               # UI strings (English, ADR-0004)
      layout/             # AppShell, TopBar, MainNav, SkipLink, PagePlaceholder
      project/            # current project (CurrentProjectProvider / useCurrentProject), shared reporting hooks
                          #   (useKpis, useSnapshots), number formatting, status labels/colours, ScreenHeader, ReportBoundary
      providers/          # AppProviders (all React providers)
      errors.ts           # MissingProviderError
    mocks/                # MSW handlers + IndexedDB Store; imported only by shared/api (dynamic import, mock mode)
```

`shared/project` is what several report screens need about "the project being viewed"; it may import `shared/api` and
`packages/ui`, never a feature. Per-feature UI strings live in `features/<x>/messages.ts`, shared wording in `shared/i18n` (ADR-0004).

Mock API store (`src/mocks`, demo mode only):
- `Store` is a key-value port over IndexedDB (`idb-keyval`); `MockDb` is the repository on top. Every key carries a
  `STORAGE_VERSION` prefix and the project id. Bump the version when a stored shape changes incompatibly: old keys are then
  never read again (and "Reset demo data", shown in mock mode only, clears them).
- No in-memory cache: every request re-reads IndexedDB, so several tabs see each other's writes. A per-project version counter
  changes on every save; an import preview records it and confirm is refused when the data changed meanwhile.
- Every stored row is validated with the contract schemas on read; invalid rows are dropped and counted, never crash a screen.
- Handlers only assemble data: rules (KPIs, L/S/X and status, row matching) come from
  `packages/domain`, per-project values from the stored project's settings, never from the project code.
- Imported rows are matched on the ADR-0007 §7 key (project, log type, Ref. No., Rev.); the F4 `importKey` (ADR-0005 A1) is
  replaced by it (ADR-0005 amendment A5).
- SharePoint cannot be reached from the browser: in mock mode the unified files arrive by manual upload only, and the mock
  records a sync run per upload so the sync status screen works. The mock reads `NEXT_PUBLIC_ALLOW_LOG_EDITS` (default `true`)
  in place of the server flag, and also accepts legacy log uploads (ADR-0011).

Rules specific to the web app:
- Routes render one feature component; no logic, no data access.
- A feature never imports another feature; `shared/` never imports a feature.
- Data access path is always: component → feature hook → `ApiClient` (from `shared/api`) → HTTP. Nothing else calls `fetch`.
- Responses are validated with the `packages/contracts` Zod schemas inside the client; screens receive contract types only.
- KPIs and other rules come from `packages/domain` (through the API); the UI never recomputes them.
- Styling uses only brand tokens from `@innovo/ui/tokens.css`: Tailwind's default palette and weights are removed, so off-brand
  classes do not compile. Fonts are self-hosted (`@fontsource/poppins`, weights 300–600).
- Workspace packages ship as TypeScript source; Next compiles them (`transpilePackages`), no package build step.
