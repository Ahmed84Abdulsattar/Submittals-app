# Low-Level Design (LLD) review — modules, layers, key flows

Review scope (test plan): "Low-Level Design (LLD) — review the LLD for adherence to architecture standards and design principles".
Reviewer: architect, 25 Nov 2026, `cf81b2d`. LLD sources: `docs/02-architecture.md` §3–7, ADR-0005, 0007–0019,
`docs/data/database.md`, `docs/api/conventions.md`, the code under `apps/api/src`.

## 1. Modules (bounded contexts) and allowed dependencies
11 modules under `apps/api/src/modules/`, each with `domain/ application/ infrastructure/ http/ <module>.module.ts index.ts`
(verified: every module folder has the four layers and an `index.ts`). The allowed module graph is data in
`apps/api/arch-rules.cjs` (`ALLOWED`) and is checked by `pnpm arch:check` in CI (`.github/workflows/ci.yml` job `verify`).

| Module | Owns | May import (index.ts only) |
|---|---|---|
| identity | users, roles, sessions, login attempts, memberships | — |
| projects | project header, review days, code lists, locations, project photo | files, identity |
| subcontractors | names from the logs | projects, submittals, identity |
| files | attachments, uploaded files, `StoragePort` | identity |
| submittals | log rows (SD/MS/AB, unified/legacy), corrections, comments | projects, files, identity |
| issues, lessons | company-wide issues / lessons (ADR-0017) | identity |
| integrations/sharepoint | `SourceFilesPort`, Graph and upload adapters, poll job | files, identity |
| importing | source files, sync runs, holds, warnings, mapping profiles, legacy path | submittals, projects, integrations/sharepoint, files, identity |
| reporting | KPI read models, monthly progress, snapshots, exports | submittals, projects, subcontractors, importing, identity |
| project-admin | admin project delete (purge ports, one transaction) | projects, importing, submittals, reporting, issues, lessons, files, identity |

Cross-module events (in process, after commit, ADR-0014): `SourceFileChanged`, `LogSynced`, `SyncFailed`, `SyncHeld`,
`CorrectionApplied`, `CorrectionConflictRaised`, `MonthClosed` (`docs/02-architecture.md` §4b).

## 2. Layer rules (enforced)
| Rule | Enforced by |
|---|---|
| `http → application → domain`; `infrastructure → application/domain`; domain imports nothing | `api-domain-is-pure`, `api-application-inward-only`, `api-http-not-infrastructure`, `api-infrastructure-not-http` (`apps/api/arch-rules.cjs`) |
| Other modules only through `index.ts` | `api-module-public-api-only`, `api-module-graph-*`, `api-module-registered` |
| Prisma only in repositories; pg-boss only in the jobs adapter; Graph only in the SharePoint adapter; cloud SDKs only in `infrastructure/`; xlsx only in the importer | `api-prisma-only-in-repositories`, `api-pg-boss-only-in-jobs-adapter`, `api-graph-only-in-sharepoint-adapter`, `api-cloud-sdks-only-in-infrastructure`, `api-xlsx-only-in-importer` |
| `packages/domain` pure; importer without DB or apps; packages never import apps | `domain-is-pure`, `importer-no-db-or-apps`, `packages-no-apps` (`.dependency-cruiser.cjs`) |
| Web: features never import features; `shared/` never imports features; only `src/shared/api` calls `fetch` | `features-no-cross-import`, `shared-no-features`, ESLint `no-restricted-imports` / `no-restricted-globals` (`packages/config/eslint/index.mjs`) |
| Files ≤ 300 lines, functions ≤ 40 lines, no `any`, no `@ts-ignore` | ESLint `max-lines`, `max-lines-per-function`, `no-explicit-any`, `ban-ts-comment` |

## 3. Runtime building blocks
- **Composition root** `AppModule.forRoot(config, role)`: platform → database → common → feature modules; the same modules
  load in the `api` and `worker` roles (`apps/api/src/app.module.ts`, `feature-modules.ts`).
- **Platform kernel** `apps/api/src/platform`: `config` (Zod env, `APP_CONFIG`), `clock` (`BUSINESS_TIME_ZONE`), `events`,
  `jobs` (`defineJob`, `JOB_QUEUE`, `JOB_REGISTRY`), `actor-context` (AsyncLocalStorage holding the signed-in user / system).
- **Database** `apps/api/src/database`: `PrismaService` (scoped client that wraps each standalone operation with the RLS
  settings), `TransactionRunner` (sets `app.user_id` / `app.user_role` as the first statement of every transaction).
- **Common HTTP** `apps/api/src/common`: auth guard, CSRF and origin checks, login rate limit, Zod pipes, problem+json
  filter, pagination, `/api/health` and `/api/ready`, OpenAPI at `/api/docs` (off in production, `API_DOCS_ENABLED=false`).

## 4. Key flows
### 4.1 Manual upload / import (unified log)
1. `POST /api/imports/analyse` (multipart, `sync:run`) → `importing/application/analyse-upload.use-case.ts`: type and size
   checks, bytes stored through `StoragePort`, workbook parsed by `packages/importer` in a worker thread pool
   (`importing/infrastructure/workbook-thread-pool.ts`: 120 s timeout, heap cap → 422 `IMPORT_FILE_INVALID`).
2. Project resolved from cell C4 (unknown code → PENDING project, admins only, D7).
3. `POST /api/imports/{uploadId}/commit` → `commit-import.use-case.ts` → `SyncFile` (4.2).

### 4.2 Sync pipeline (`importing/application/sync-file.use-case.ts`)
Triggered by an upload commit (api process) or by the `importing.sync-file` job (worker; one active job per source file).
1. Parse with the mapping profile (header text, aliases; ADR-0007). Missing required column / Project Code → file rejected,
   last good data stays.
2. `packages/domain`: row keys (ADR-0007 §7), L/S/X, status, discipline / group; Overdue Days kept as read.
3. Diff vs stored rows. Holds (ADR-0008 A1/A3): `MANY_ROWS_REMOVED` (>20 %), `EMPTY_FILE_WOULD_REMOVE_ALL`,
   `TOO_MANY_SKIPPED` (>25 %), `LEGACY_SWITCH` → run `NEEDS_CONFIRMATION`, nothing applied.
4. One transaction: `submittals` upsert (`UNIQUE (project_id, row_key)`), soft-remove, retire legacy rows on switch,
   `reconcile-corrections.ts` (match → resolved; Excel changed → conflict), sync run + warnings + skipped rows.
5. After commit: `LogSynced` → reporting refreshes `refresh_kpi_views()`.
Tests: `apps/api/test/importing/*.int.test.ts` (sync acceptance, holds, legacy switch, upload guards, SharePoint sync).

### 4.3 SharePoint sync (ADR-0008, ADR-0009)
`integrations/sharepoint.poll` (cron `SHAREPOINT_POLL_MINUTES`, worker) → `poll-folders.use-case.ts`: Graph delta per
watched folder (SD, MS, AB), eTag compare → `SourceFileChanged` per new version → `importing.sync-file` job → 4.2. Graph
client only in `integrations/sharepoint/infrastructure/graph/`; `SHAREPOINT_AUTH=app` (client credentials,
`Sites.Selected` read) in production. `submittals sharepoint-check` CLI verifies token, site, library and folders.

### 4.4 KPI calculation
`reporting/application/get-kpis.ts` → `kpi-summary.ts` loads the effective rows (TM corrections applied) of one log type
for the project or the portfolio and calls `@innovo/domain` (`computePortfolioKpis`, `computeSubcontractorKpis`,
`computeMonthlyProgress`); counts are summed across projects and rates recomputed, never averaged. The SQL materialized
views `mv_kpi_latest` / `mv_kpi_monthly` (project-list figures, refreshed by `read-model-refresher.ts` after a sync) are
reachable only through the filtering `security_barrier` views `v_kpi_latest` / `v_kpi_monthly` (ADR-0019 option 3).
Rates are `number | null`, unrounded; the UI only formats.
Acceptance: `docs/data/fixtures/ms-sample-expected.json`.

### 4.5 Technical Manager corrections (ADR-0012)
`POST /projects/{p}/submittals/{id}/corrections` (`submittal:correct`, TM only; 403 `LOG_EDITS_DISABLED` when
`ALLOW_LOG_EDITS=false`) → `create-correction.ts`: Input fields only, reason required (DB CHECK
`corrections_reason_required`), one open correction per row + field (partial unique index), `overrides` jsonb updated in the
same transaction, audit entry, `CorrectionApplied`. Conflicts are decided with `decide-correction.ts` (keep / accept Excel).

### 4.6 Month close (ADR-0010)
`POST /projects/{p}/snapshots/{month}/close` (`snapshot:close`, admin, ended months only) → `close-month.ts` /
`freeze-snapshot.ts` → `buildMonthEndSnapshot` (packages/domain) over the last good effective rows → `month_snapshots` +
`month_snapshot_rows` (append-only triggers). Re-close (`snapshot:reclose`, reason required) inserts version n+1.
`GET /months/awaiting-close` lists ended months not closed (D62).

### 4.7 Authentication, authorisation and RLS
1. `POST /api/auth/login` (public, rate-limited per IP, 100 / 15 min) → argon2id verify; 5 failures → 423
   `ACCOUNT_LOCKED` for 15 min; session token random, only its SHA-256 stored; cookies `__Host-innovo_session` (httpOnly,
   Secure, SameSite=Strict) and `__Host-innovo_csrf`.
2. Every request: auth guard (`common/auth/auth.guard.ts`) → session lookup through the SECURITY DEFINER function
   `app_session_by_token_hash()` → idle (`SESSION_IDLE_MINUTES`, 120) and absolute (`SESSION_ABSOLUTE_HOURS`, 12) expiry
   → `mustChangePassword` allow-list → CSRF double submit + `Origin` check on writes → permission (`@RequirePermission`)
   → project scope (404 if not a member of an ACTIVE project).
3. `actorContext.bindUser(id, role)`; every transaction then sets `app.user_id` / `app.user_role`; PostgreSQL policies
   return only the user's projects (ADR-0019, A1: settings honoured only for `innovo_app` members; admin rights read from
   `app_private.principals`, never from a setting). Jobs run as `SYSTEM` on the `innovo_worker` login only.
Details: `auth-review.md`.

## 5. Design principles check
| Principle | Observation | Evidence |
|---|---|---|
| Single responsibility, one use case per class | use cases are separate files (`*.use-case.ts` in importing; one file per action in submittals and reporting); file ≤ 300 lines rule holds (lint) | `pnpm lint` in CI |
| Dependency inversion (ports) | `StoragePort`, `SourceFilesPort`, `JobQueue`, `Clock`, repository ports in `application/ports.ts` | module `ports.ts` files |
| Configuration as data | review days, code lists, mapping profiles, rejection target are per-project / per-template rows; `packages/domain/eslint.config.mjs` forbids rules importing seed data | `reference_sets`, `mapping_profiles`, ADR-0005 |
| Typed errors → one filter | domain errors mapped by code to RFC 7807 (`DOMAIN_ERROR_PROBLEM`, 29 `PROBLEM_CODES`) | `packages/contracts/src/problem.ts` |
| Backward-compatible migrations | forward-only, expand / contract (rollback swaps images only) | ADR-0018 §5, `docs/data/database.md` §1 |

## 6. Findings
| # | Severity | Finding | Recommendation | Owner |
|---|---|---|---|---|
| L1 | Low | Uploads are parsed and synced in the **api** process (thread pool), SharePoint files in the **worker**. A burst of large uploads competes with interactive requests (1 vCPU per api replica). | Acceptable at current volume (perf results, `docs/testing/performance/`); if needed, send uploads through the `importing.sync-file` job too. | architect + data engineer |
| L2 | Low | Login rate limit is in memory per api replica (documented in `login-rate-limit.ts`); with 3 replicas the per-IP limit is up to 3×. The per-account lockout in PostgreSQL is the shared limit. | Accept; revisit if a shared store is added. | API engineer |
| L3 | Low | No tracing (OpenTelemetry) — only request ids in pino logs. | Add an OpenTelemetry → Azure Monitor exporter as an infrastructure adapter if Application Insights is required (ops). | devops |
| L4 | Info | the open review findings list (16 Nov) still lists items that the D58/D59 round closed (S1 demo build guard, S2 web headers, S10 parse limits). | Refresh the list. | project management / reviewers |
| L5 | Medium — **planned (D68)** | Read use cases load and compute the whole log per request (`kpi-summary.ts`, register view) and slice afterwards: CPU-bound and memory-heavy at portfolio scale (performance testing: p95 2.8 s at 50 users on 40 projects / 89k rows, 3 GB RSS). | Now: concurrency cap + bounded waits on heavy portfolio routes. Next round: a version-stamped cache of each log's computed rows / KPIs in `reporting` / `submittals` infrastructure, stamped by a `log_versions` table bumped by statement-level triggers (exact across api and worker; expand-only migration, RLS on the table); stamp read before loading the misses; per-process LRU bounded by rows with a TTL; invariant: row visibility depends on project membership only (test). ADR-0020 (accepted 26 Nov), implementation next round. Risk R-PERF1. | backend + architect |

Result: the implementation follows the documented LLD; the boundaries are machine-checked on every PR.
