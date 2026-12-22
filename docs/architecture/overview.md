# Architecture overview

Style: a **modular monolith** with **hexagonal layering** inside every module. One deployable is simple to run, while
strict, machine-checked module boundaries keep the code maintainable and let a module (for example `reporting` or
`importing`) be extracted into its own service later without a rewrite (ADR-0001).

The detailed reference is [docs/02-architecture.md](../02-architecture.md); this page is the map. Related pages:
[data model](data-model.md), [data flows](data-flow.md), [security](security.md), [deployment](deployment.md).

## 1. System context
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
The platform has no outbound e-mail: notices (failed or held syncs, months awaiting close, overdue items) are shown in
the app. The only external system is SharePoint, reached through Microsoft Graph.

## 2. Containers
```mermaid
flowchart TB
  U["Browser"]
  subgraph RUN["Runtime (Azure Container Apps, or one VM with Docker Compose + Caddy)"]
    WEB["web — apps/web<br/>Next.js standalone server<br/>/api/* route handler forwards to the api"]
    API["api — apps/api (dist/main.js)<br/>NestJS modular monolith<br/>REST + OpenAPI, internal ingress only"]
    WRK["worker — same image (dist/worker.js)<br/>pg-boss handlers: SharePoint poll, log sync,<br/>register index, month-end, nightly prunes<br/>1 replica, safe with more (ADR-0014 A4)"]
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
| Container | Responsibility | Scaling |
|---|---|---|
| web | renders the UI, serves bundled fonts and assets, forwards `/api/*` to the api (one origin for the SameSite=Strict cookies), sets the nonce CSP and security headers | 1–2 replicas |
| api | every HTTP endpoint, uploads and their analysis (Excel parsing in a bounded worker-thread pool), corrections, month close, exports | 1–2 replicas, stateless (sessions in PostgreSQL) |
| worker | scheduled SharePoint poll and the `importing.sync-file` jobs; runs as SYSTEM in the database | exactly 1 replica (schedules must not run twice) |
| migrate job | schema migrations before every rollout, as the schema owner | one run per release |

## 3. Shared packages
```mermaid
flowchart LR
  WEB["apps/web"] --> CT["packages/contracts<br/>Zod schemas, ENDPOINTS,<br/>openapi.json, password rule"]
  WEB --> UI["packages/ui<br/>brand tokens, components"]
  WEB -->|"browser preview"| IMP
  API["apps/api"] --> CT
  API --> DOM["packages/domain<br/>KPIs, L/S/X, status, corrections,<br/>snapshots, subcontractor keys"]
  API --> IMP["packages/importer<br/>xlsx to records, mapping profiles,<br/>zip and macro checks"]
  IMP --> DOM
  CT -. types .-> DOM
```
- `packages/domain` is pure TypeScript with no dependencies: every rule receives the project settings and the report
  date as parameters, so tests can pin a date and no project value is ever a constant (ADR-0005).
- `packages/contracts` is the single source of truth for API shapes; the OpenAPI 3.1 document is generated from it and
  committed (`packages/contracts/openapi.json`, snapshot-tested).
- `packages/importer` never touches the database; it turns a workbook into records plus row warnings (ADR-0007).
- Packages never import apps (`packages-no-apps`).

## 4. Backend modules and allowed dependencies
Twelve bounded contexts under `apps/api/src/modules/`. A solid arrow A → B means A imports B's `index.ts`. A dashed
arrow A -.-> B is a domain event: B subscribes to A's event, so B imports A's `index.ts` (the publisher owns the event
definition). Every module may also import `identity`. Anything else fails `pnpm arch:check`.

```mermaid
flowchart LR
  ID["identity<br/>users, roles, sessions, RBAC"]
  PR["projects<br/>header, review days, code lists,<br/>locations, photo"]
  SC["subcontractors<br/>names from the logs"]
  SU["submittals<br/>SD, MS, AB rows, revisions,<br/>corrections, comments"]
  FI["files<br/>attachments,<br/>StoragePort"]
  IS["issues<br/>concerns, impact log<br/>(company-wide)"]
  LE["lessons<br/>lessons learned<br/>(company-wide)"]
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
```
| Module | May import (`index.ts` only) | Owns |
|---|---|---|
| identity | — | admin-managed local users, roles and permissions, sessions, login attempts, project membership |
| projects | files, identity | project header (code from cell C4), review days, per-project code lists and locations, project photo |
| subcontractors | projects, submittals, identity | subcontractor names as they appear in the logs; one subcontractor across projects by normalised name |
| files | identity | attachments (app-only files on a submittal) and `StoragePort` (local disk or Azure Blob), through which every module stores bytes; the Excel log files are source files, owned by importing |
| submittals | projects, files, identity | log rows of every log type and source, Technical Manager corrections and conflict review, comments |
| issues | submittals, identity (company-wide, ADR-0017; A2: the submittals an issue affects) | Area of Concern / Impact Log issues |
| lessons | identity (company-wide, ADR-0017) | lessons learned |
| integrations/sharepoint | files, identity | `SourceFilesPort`, Graph and manual-upload adapters, watched folders, delta tokens, poll job |
| importing | submittals, projects, integrations/sharepoint, files, identity | source files, sync runs, holds, row warnings, skipped and review rows, mapping profiles, legacy path |
| reporting | submittals, projects, subcontractors, importing, issues, identity | KPI and progress read models, month-end snapshots and reports, exports (Excel, PDF) |
| project-admin | projects, importing, submittals, reporting, issues, lessons, files, identity | admin project delete: preview counts, then one purge transaction; owns no tables |

The graph is data in `apps/api/arch-rules.cjs` (`ALLOWED`), and a module folder without an entry fails the check.
The owner module of every table is data too (`apps/api/test/architecture/table-ownership.ts`, ADR-0032); a unit test
fails on an unlisted read or write of another module's table.
Cross-module events run in process after the commit (ADR-0014 §3, A5). Two exist; they keep the SharePoint integration
from importing `importing`:

| Event | Publisher | Subscriber |
|---|---|---|
| `SourceFileChanged` | integrations/sharepoint | importing (queues an `importing.sync-file` job) |
| `SourceFilesGone` | integrations/sharepoint | importing (queues `importing.mark-gone-files`) |

Everything else between modules is a call through `index.ts` or a job; KPI counts are written in the transaction that
changes the rows (ADR-0020, ADR-0030), so no event is needed to refresh them.

## 5. Layers inside every module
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
| Rule | Enforced by |
|---|---|
| `http → application → domain`; `infrastructure → application/domain`; domain imports nothing | `api-domain-is-pure`, `api-application-inward-only`, `api-http-not-infrastructure`, `api-infrastructure-not-http` |
| Other modules only through `index.ts` | `api-module-public-api-only`, `api-module-graph-*`, `api-module-registered` |
| Prisma only in repositories; pg-boss only in the jobs adapter; Graph only in the SharePoint adapter; cloud SDKs only in `infrastructure/`; xlsx only in the importer | `api-prisma-only-in-repositories`, `api-pg-boss-only-in-jobs-adapter`, `api-graph-only-in-sharepoint-adapter`, `api-cloud-sdks-only-in-infrastructure`, `api-xlsx-only-in-importer` |
| `common` and `database` never import modules; `platform` is a kernel reached through its `index.ts` files | `api-common-no-modules`, `api-database-no-modules`, `api-platform-is-kernel`, `api-platform-public-api-only` |
| `packages/domain` pure; importer without database or apps; no circular dependencies; no test code in production | `domain-is-pure`, `importer-no-db-or-apps`, `no-circular`, `no-test-code-in-prod` |
| Files ≤ 300 lines, functions ≤ 40 lines, no `any`, no `@ts-ignore` | ESLint `max-lines`, `max-lines-per-function`, `no-explicit-any`, `ban-ts-comment` |

Runtime building blocks of the API (`apps/api/src`):
- `main.ts` / `worker.ts` — entry points of the two processes, one build, one image.
- `app.module.ts` — composition root `AppModule.forRoot(config, role)`: platform → database → common → feature modules;
  both processes load the same modules.
- `platform/` — shared kernel: `config` (Zod-validated environment, `APP_CONFIG`), `clock` (business date in
  `BUSINESS_TIME_ZONE`), `events`, `jobs` (`defineJob`, `JOB_QUEUE`, `JOB_REGISTRY`), `actor-context` (the signed-in user
  or SYSTEM, carried to the database for row-level security).
- `database/` — Prisma client, `TransactionRunner` (sets the row-level security context on every transaction), SQL
  views, the per-log advisory locks, seed.
- `common/` — HTTP layer: auth guard, CSRF and origin checks, rate limits, capacity guards, Zod pipes, problem+json
  filter, pagination, `/api/health` and `/api/ready`, OpenAPI at `/api/docs` (off in production).

## 6. Frontend
```mermaid
flowchart LR
  R["src/app<br/>routes (thin)"] --> F["src/features/&lt;name&gt;<br/>screens + typed hooks"]
  F --> S["src/shared/api<br/>ApiClient, createApiClient()<br/>TanStack Query, the only fetch site"]
  F --> SH["src/shared/*<br/>layout, project, kpi, filters, i18n"]
  F --> UI["packages/ui"]
  S -->|"fetch /api/*"| PXY["src/app/api/[...path]<br/>route handler"] --> API["apps/api"]
  S -. "Zod validation" .-> C["packages/contracts"]
  API --> D["packages/domain"]
```
- Features: `auth`, `dashboard` (portfolio and project), `register`, `progress`, `subcontractors`, `import`, `files`,
  `issues`, `lessons`, `projects-admin`, `users`. Each exposes an `index.ts`; routes import only that.
- A feature never imports another feature, and `shared/` never imports a feature (`features-no-cross-import`,
  `shared-no-features`). Only `src/shared/api` calls `fetch` (ESLint `no-restricted-globals`).
- Responses are validated with the contract schemas inside the client; screens receive contract types only. KPIs and
  rules come from the API; the UI only formats them.
- There is one API, the real one (ADR-0028). The contract suite holds the web app's client and the API together (ADR-0006).
- Styling uses only the brand tokens from `@innovo/ui/tokens.css`; Tailwind's default palette is removed, so
  off-brand classes do not compile. Fonts are self-hosted. English only (ADR-0004); WCAG 2.1 AA; works at 360 px.

## 7. Scalability path
1. Today: web, api and worker as Container Apps (1–2 replicas for web and api), PostgreSQL Flexible Server, Blob storage.
2. Horizontal: the api is stateless; replicas scale on concurrent requests. Heavy portfolio reads are bounded per
   process by a concurrency gate (503 `SERVICE_BUSY` when full, see [security.md](security.md#8-rate-limits-and-capacity-guards)).
3. Next: a version-stamped cache of evaluated log views (ADR-0020) removes repeated per-request evaluation at portfolio
   scale.
4. If needed: extract `reporting` (read-heavy) or `importing` (CPU-heavy) into services; the boundaries already exist and
   the in-process events become a message bus.
