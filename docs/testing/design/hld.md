# High-Level Design (HLD) review — Innovo Submittals Platform

Review scope (test plan): "High-Level Design (HLD) — review the HLD to ensure alignment with business and technical requirements".
Reviewer: architect, 25 Nov 2026, commit cf81b2d.
Primary HLD: `docs/02-architecture.md` (sections 1–8). Business source of truth: `docs/05-unified-template-brief.md`,
decisions the requirements backlog (D1–D69). Diagrams for this review: `docs/diagrams/{application,deployment,infrastructure,network,data-flow,er}.mmd`.

## 1. System in one paragraph
A web application that turns each project's unified Excel submittal logs (Shop Drawing SD, Material Submittal MS, As
Built AB) into a live register and KPI dashboards for all Innovo projects. Excel stays the master record (Q9): logs are
read from SharePoint through Microsoft Graph (read only) or uploaded by hand; the app never writes back. Only the
Technical Manager may correct a field, as an audited override (ADR-0012). Admins close month-end snapshots, which are frozen
(ADR-0010). Users are local accounts created by an admin (ADR-0013, no SSO).

## 2. Architecture style and main components
| Component | Technology | Evidence |
|---|---|---|
| Web | Next.js App Router, TanStack Query, Tailwind with brand tokens; `/api/*` forwarded to the api by a route handler (same origin) | `apps/web`, `apps/web/src/app/api/[...path]/route.ts`, ADR-0018 option 1c |
| API | NestJS modular monolith, 11 bounded contexts, hexagonal layers per module | `apps/api/src/modules/*`, `docs/02-architecture.md` §3–4 |
| Worker | Same image, `dist/worker.js`; pg-boss jobs (SharePoint poll, file sync) | ADR-0014, `docs/02-architecture.md` §4b |
| Shared packages | `contracts` (Zod = API shapes + OpenAPI), `domain` (all KPI and status rules), `importer` (xlsx → records), `ui` | `packages/*`, ADR-0005, ADR-0006 |
| Data | PostgreSQL 16 (data + job queue), row-level security on every table | `apps/api/prisma/schema.prisma`, ADR-0019 |
| Files | `StoragePort`: Azure Blob or local disk by env var | ADR-0002, `docs/02-architecture.md` §7 |
| External | Microsoft Graph (SharePoint) only, behind `SourceFilesPort` | ADR-0008, ADR-0009 |
| Hosting | Azure Container Apps + PostgreSQL Flexible Server + Blob (D58); single-VM Docker fallback | ADR-0018, `infra/azure/`, `docker-compose.prod.yml` |

Diagrams: application `docs/diagrams/application.mmd`, deployment `deployment.mmd`, infrastructure
`infrastructure.mmd`, network `network.mmd`, data flow `data-flow.mmd`, ER `er.mmd`;
existing context / container / module / layer diagrams `docs/diagrams/1-…4-*.mmd`.

## 3. Alignment with business requirements
| Requirement (source) | Where the design meets it | Check |
|---|---|---|
| All projects, one SD + MS + AB log each, project from cell C4 (docs/05 §4, D41) | `projects` module; `source_files` per project + log type; `findProjectByCode` | `apps/api/test/importing/import-flow.int.test.ts` |
| Only latest revision `L` counted; codes A B C D E TR, UR, NS (docs/05 §4–5) | `packages/domain` rules (`revisionStateOf`, `statusOf`, `computeKpis`) used by mock and backend | fixture `docs/data/fixtures/ms-sample-expected.json`, `packages/domain` unit tests |
| Excel is master, no write-back (Q9) | No row-create or row-patch endpoint (`docs/api/conventions.md` §8); Graph adapter read only (`Sites.Selected` read) | `packages/contracts/openapi.json` (98 operations, none creates rows) |
| TM corrections audited, reconciled each sync (ADR-0012) | `corrections` table + `overrides` layer, reconcile in the sync transaction | `apps/api/test/submittals/corrections.int.test.ts`, `e2e/sync-corrections.spec.ts` |
| Frozen month-end snapshots (ADR-0010) | `month_snapshots` append-only (trigger), re-close = new version | `apps/api/test/modules/reporting.int.test.ts`, `e2e/month-close.spec.ts` |
| Legacy logs during transition (ADR-0011) | legacy mapping profiles, `LEGACY_SWITCH` hold, `retiredAt` | `apps/api/test/importing/legacy-switch.int.test.ts` |
| No e-mail (D62); local accounts only (ADR-0013) | no SMTP client or setting; notices in app (`GET /imports/attention`, `GET /months/awaiting-close`) | ADR-0013 A1 |
| Security in depth (D59) | separate web/api services, api internal-only, DB private, least-privilege roles, RLS | ADR-0018, ADR-0019, `apps/api/test/db/rls*.int.test.ts` |

## 4. Alignment with technical requirements
| Requirement | Design | Evidence |
|---|---|---|
| Portable: on-prem or Azure (ADR-0002) | Docker images only; vendor SDKs only inside infrastructure adapters, enforced by `api-cloud-sdks-only-in-infrastructure`, `api-graph-only-in-sharepoint-adapter` | `apps/api/arch-rules.cjs`, `pnpm arch:check` |
| No internet assumed at run time | Fonts bundled (`@fontsource/poppins`), Swagger assets from `swagger-ui-dist`, `SHAREPOINT_ENABLED=false` keeps manual upload | `apps/api/src/common/http/docs.ts`, `docs/02-architecture.md` §9 |
| Config validated at start | Zod env schema; exit code 78 with the variable names | `apps/api/src/platform/config/env.schema.ts`, runbook "Health check" |
| Sizing (D66) | Expected load: **at most 50 concurrent users** (product owner D66, 26 Nov; replaces the plan's "3,000 employees" example) ≈ 12 req/s nominal, ≈ 24 req/s peak. Default sizing (api and web min 1 / max 2 replicas — lowered from 3 on 26 Nov, worker 1, PostgreSQL Burstable B2s) is comfortably over-provisioned for that; headroom measured on the laptop only (`docs/testing/performance/`; Azure runs not planned, D69). **D68:** at portfolio scale (~40 projects / ~90k rows) the API is CPU-bound because each request computes the whole log; fine at go-live data (~35 × smaller); safety guards now, a version-stamped cache of computed log views next round (R-PERF1) | D66, D68, `infra/azure/modules/apps.bicep` |
| Scale path | Stateless api (sessions in PostgreSQL), 1–2 replicas by default (parameter, up to more if needed); worker 1 replica; extract `reporting` / `importing` later | `infra/azure/modules/apps.bicep`, `docs/02-architecture.md` §8 |
| One rule engine | KPIs computed only in `packages/domain`; UI never recomputes (CONTRIBUTING.md §4.6) | `.dependency-cruiser.cjs` `domain-is-pure`, ESLint |

## 5. Findings
| # | Severity | Finding | Recommendation | Owner |
|---|---|---|---|---|
| H1 | Low — **closed 25 Nov** | `docs/02-architecture.md` §7 listed "OpenTelemetry"; the code has pino JSON logs with `x-request-id` only. | Fixed by the project management: §7 now says pino + request id + Log Analytics, no OpenTelemetry SDK. An exporter can still be added behind an adapter if Application Insights is wanted (`lld.md` L3). | project management |
| H2 | Low — **closed 25 Nov** | CONTRIBUTING.md §6 slice S9 "Notifications" was superseded by D62 / ADR-0013 A1 (`CONTRIBUTING.md` §2 already said "No e-mail"). | Fixed by the project management: S9 = in-app notices only. | project management |
| H3 | Low — **closed 26 Nov** | `docs/02-architecture.md` §6 step 1 names two watched folders (SD, MS); the code and Bicep have three (`SHAREPOINT_AB_FOLDER`, ADR-0015). Env table default `UPLOAD_MAX_MB` 50 (code) vs 20 (Bicep default). | Fixed by the project management 26 Nov: docs/02 lists three folders (SD, MS, AB); `UPLOAD_MAX_MB` = 50 everywhere (infra and compose aligned by operations). | project management / devops |
| H4 | Info — **decided (D64)** | Single region, zone redundancy off, PostgreSQL HA off (cost choice, `postgres.bicep`, `environment.bicep`). 26 Nov: environment now zone-redundant, storage GZRS. | D64: geo-redundant backup ON (UAE Central), PITR 30 days, no HA standby, Blob soft delete + versioning; RPO ≈ minutes, RTO ≈ 1 h in-region, a few hours for a geo-restore. In Bicep since 26 Nov (`postgresGeoRedundantBackup` default `true`); `risk-register.md` R4. | product owner / devops |

Result: the HLD meets the confirmed business rules and the technical constraints; four documentation-level findings, none
blocking (H1, H2 closed and H4 decided (D64) on 25 Nov; H3 closed 26 Nov).
