# Innovo Submittals Platform

The Submittals Platform turns the Excel submittal logs of every Innovo construction project into one live register and
dashboard. Each project keeps its Shop Drawing (SD), Material Submittal (MS) and As Built (AB) logs in SharePoint; the
platform reads them (Microsoft Graph, read only, or a manual upload), recalculates the template's rules (latest
revision, status, review periods), and gives document controllers, engineers, the Technical Manager and management a
register, project and portfolio KPIs, monthly progress, subcontractor performance and frozen month-end reports. Excel
stays the master record: the app never writes back, and only the Technical Manager may correct a field, as an audited
override.

## Key features
- **All projects, one platform** — portfolio and per-project views; a project is identified by its Project Code
  (cell C4), never by the file name; per-project review days, code lists and targets as data.
- **Live sync from SharePoint** — Graph delta polling of the SD, MS and AB folders, eTag change detection, manual upload
  as fallback, safety holds before large removals, a transitional importer for old-format logs.
- **Register** — every revision of every submittal with server-side filters, search and revision history; comments
  and attachments kept in the app.
- **KPIs from one rule engine** — approval rate, under review, revise / rejected, overdue, late vs plan, status by group,
  discipline, subcontractor and location breakdowns, 12-month progress; all computed in `packages/domain`.
- **Technical Manager corrections** — field-level overrides with a required reason, audited, reconciled with every sync
  (auto-resolved or raised as a conflict).
- **Frozen month-end snapshots** — closed by an admin, read-only, versioned on re-close; exports to Excel and PDF.
- **Issues and lessons learned** — company-wide Area of Concern, Impact Log and lessons, managed in the app.
- **Security in depth** — admin-managed local accounts, strong passwords, server-side sessions, CSRF protection, role
  permissions per route and PostgreSQL row-level security per project.
- **Portable deployment** — Docker images; Azure Container Apps in production, a single Linux VM as fallback.

## Tech stack
| Layer | Technology |
|---|---|
| Web | Next.js (App Router), React, TanStack Query, Tailwind CSS with brand tokens, MSW mock API for demo mode |
| API and worker | NestJS modular monolith, Prisma 7, pg-boss jobs (queue inside PostgreSQL) |
| Shared packages | Zod contracts (+ generated OpenAPI 3.1), pure domain rules, Excel importer (SheetJS), UI components |
| Database | PostgreSQL 16 with row-level security on every table |
| Files | `StoragePort`: Azure Blob Storage or local disk |
| Integrations | Microsoft Graph (SharePoint, read only) behind `SourceFilesPort` |
| Tooling | pnpm workspaces, Turborepo, TypeScript strict, ESLint, dependency-cruiser, Prettier |
| Tests | Vitest, Supertest + Testcontainers, Playwright, axe-core, autocannon |
| Delivery | Docker, GitHub Actions, GitHub Container Registry, Azure Bicep |

## Architecture at a glance
```mermaid
flowchart LR
  U["Browser"] -->|"HTTPS, one origin"| WEB["web<br/>Next.js<br/>/api/* forwarder"]
  WEB -->|"HTTP inside the environment"| API["api<br/>NestJS modular monolith<br/>REST + OpenAPI"]
  API --> PG[("PostgreSQL 16<br/>data + job queue<br/>row-level security")]
  WRK["worker<br/>same image<br/>pg-boss jobs"] --> PG
  API -->|StoragePort| BLOB[("Blob storage<br/>or local disk")]
  WRK -->|StoragePort| BLOB
  WRK -->|"SourceFilesPort<br/>Graph, read only"| SP[("SharePoint<br/>SD, MS, AB logs")]
  API -. rules .-> DOM["packages/domain<br/>KPIs, L/S/X, status"]
  WEB -. types .-> CT["packages/contracts<br/>Zod"]
  API -. types .-> CT
```
Details: [docs/architecture/overview.md](docs/architecture/overview.md).

## Repository structure
```
apps/
  api/                 NestJS API and background worker (one image), Prisma schema and migrations
  web/                 Next.js web application, mock API for demo mode
packages/
  contracts/           Zod schemas for every request and response; generated openapi.json
  domain/              pure business rules: KPIs, revision state, status, corrections, snapshots
  importer/            Excel workbook to validated records, mapping profiles (unified and legacy)
  ui/                  design system: brand tokens and components
  config/              shared ESLint and TypeScript configuration
infra/azure/           Bicep templates and the rollout script for Azure
docker/                container entrypoint and Caddy configuration (single-VM fallback)
e2e/                   Playwright suites: end-to-end, security, compatibility, accessibility, production smoke
scripts/               development runner, database backup / restore, operations, performance harness
docs/                  architecture, ADRs, data and API conventions, operations, test reports
source-data/           local folder for source Excel files (contents are never committed)
```

## Prerequisites
- **Node.js 20+** (CI and the images use Node 24) and **pnpm** (`npm i -g pnpm`; version pinned in `package.json`).
- Git.
- Optional: Docker, for `docker compose` PostgreSQL or to build the images. Without Docker, `pnpm dev` starts an
  embedded PostgreSQL, so no admin rights are needed.

## Quick start
```bash
pnpm i          # install dependencies and generate the Prisma client
pnpm dev        # local PostgreSQL + migrations + API + worker (watch mode) + web app
pnpm db:seed    # reference data and the first admin account (password printed once)
```
- **Local database.** If `DATABASE_URL` is not set, `pnpm dev` starts an embedded PostgreSQL 16 (`pnpm db:local`,
  port 54329, data in the git-ignored `var/` folder) and applies the migrations. With Docker you can use
  `pnpm db:up` instead and set `DATABASE_URL` yourself.
- **No `.env` needed for development.** The runner (`scripts/dev/api-dev.mjs`) fills safe development defaults for every
  variable that is not set: local file storage in `var/storage`, SharePoint sync off, `ALLOWED_EMAIL_DOMAIN=innovogroup.com`
  and a new random `SESSION_SECRET` on every run. Values from your shell or a `.env` created from `.env.example` win.
- **Check:** http://localhost:4000/api/health answers `{"status":"ok"}`; API docs at http://localhost:4000/api/docs;
  the web app at http://localhost:3000.
- **Lost the local admin password?** `node scripts/dev/with-dev-env.mjs --filter @innovo/api db:reset-admin [email]`
  prints a new one-time password.

### Demo mode and live mode (`NEXT_PUBLIC_API_MODE`)
The web app talks to one of two APIs that implement the same `ApiClient` and the same contracts:
- **`mock` (demo mode, default)** — an in-browser mock API (MSW + IndexedDB) with demo accounts on the sign-in page.
  Nothing else needs to run: `pnpm dev:web`.
- **`live`** — the real NestJS API. Start it with `pnpm dev:api`, then the web app with the mode set:
  ```bash
  NEXT_PUBLIC_API_MODE=live pnpm dev:web     # API_PROXY_TARGET=http://localhost:4000 by default
  ```
  Next.js forwards same-origin `/api/*` to the API, so the session cookie (httpOnly, SameSite=Strict) and the CSRF cookie
  belong to one site. Sign in with the admin from `pnpm db:seed`; the admin creates every other user. The mode is read
  at build time.

## Common scripts
| Command | What it does |
|---|---|
| `pnpm dev` | database + migrations + API + worker + web (Ctrl+C stops everything) |
| `pnpm dev:api` / `pnpm dev:web` | backend only / web only (mock API unless `NEXT_PUBLIC_API_MODE=live`) |
| `pnpm build` | build every app and package (Turborepo) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript across the workspace |
| `pnpm test` | unit tests of every package, including the contract suite on the mock API |
| `pnpm test:e2e` | Playwright end-to-end suite (demo mode) |
| `pnpm arch:check` | dependency-cruiser boundary check (module, layer and feature rules) |
| `pnpm db:migrate` / `pnpm db:seed` / `pnpm db:studio` | Prisma migrate dev / seed / Prisma Studio |
| `pnpm db:local` / `pnpm db:local:stop` | start / stop the embedded PostgreSQL |
| `pnpm db:backup` / `pnpm db:restore` | logical backup / restore into a new database (see `docs/data/database.md` §8) |
| `pnpm docker:build:api` / `pnpm docker:build:web` / `pnpm docker:smoke` | build the images locally and smoke-test them |
| `pnpm storybook` | component explorer of `packages/ui` |
| `pnpm format` | Prettier |

## Testing
| Suite | Command | Notes |
|---|---|---|
| Unit | `pnpm test` | Vitest in every package: domain rules, use cases, guards, components |
| API integration | `pnpm --filter @innovo/api test:int` | real PostgreSQL 16 (Testcontainers or embedded), runs on the restricted runtime login with RLS |
| Contract | `pnpm --filter @innovo/web test` / `pnpm --filter @innovo/web test:contract:live` | one behavioural suite against the mock API and against the real API + worker on a throw-away database (ADR-0006) |
| End-to-end | `pnpm test:e2e` | Playwright on the demo build; see [e2e/README.md](e2e/README.md) |
| Security | `pnpm --filter @innovo/api exec vitest run --config vitest.int.config.ts test/security/<file>` and `pnpm exec playwright test -c e2e/security/playwright.security.config.ts` | access control, SQL injection, XSS, sessions, uploads, misconfiguration, direct database access, CSP |
| Compatibility and accessibility | `pnpm exec playwright test -c playwright.compat.config.ts --project="compat-*"` / `--project=a11y` | Chromium, Firefox, WebKit, phone and tablet viewports; axe-core WCAG 2.1 AA scans and keyboard paths |
| Performance | `node scripts/perf/early-check.mjs --name x1` | load, stress and soak harness; see [scripts/perf/README.md](scripts/perf/README.md) |
| Production smoke | `pnpm exec playwright test -c e2e/smoke/playwright.smoke.config.ts` | read-only checks of a deployed instance |

Results and findings of the test campaigns: [docs/testing/](docs/testing/).

## Configuration
Every setting is an environment variable, validated with Zod before the API starts; a missing or invalid value stops the
process with the list of variable names. [`.env.example`](.env.example) documents each variable and its default
(`apps/web/.env.example` for the web build). Required in production: `DATABASE_URL` and `SESSION_SECRET`; production
also refuses placeholder secrets and insecure cookies. The full table is in
[docs/02-architecture.md §7](docs/02-architecture.md#7-cross-cutting).

## Deployment
Production runs on **Azure**: Container Apps (web, api, worker, migrate job), PostgreSQL Flexible Server with private
access, Blob storage, images from GitHub Container Registry, released from `v*` tags and rolled out by an approved
workflow with automatic rollback. A single Linux VM with `docker-compose.prod.yml` and Caddy is the fallback.
See [docs/architecture/deployment.md](docs/architecture/deployment.md), [infra/azure/README.md](infra/azure/README.md)
and the [operations runbook](docs/ops/runbook.md).

## Documentation
The documentation index is [docs/README.md](docs/README.md). Start with:
- [Architecture overview](docs/architecture/overview.md), [data model](docs/architecture/data-model.md),
  [data flows](docs/architecture/data-flow.md), [security](docs/architecture/security.md),
  [deployment](docs/architecture/deployment.md)
- [Unified template brief](docs/05-unified-template-brief.md) — business rules and KPI definitions
- [Architecture decision records](docs/adr/)
- [Engineering guidelines](CONTRIBUTING.md)

## License
Proprietary — © Innovo Group. All rights reserved.
