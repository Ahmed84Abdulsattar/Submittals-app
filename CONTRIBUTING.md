# Contributing — engineering guidelines

These are the engineering rules of the Submittals Platform. They apply to every change, and most of them are
checked automatically in CI (ESLint, dependency-cruiser, type checks, tests). Code comments refer to them by section,
for example "CONTRIBUTING.md §4.7" means rule 7 of section 4 (Architecture rules). Keep the numbering stable when you
edit this file.

If a task conflicts with these rules, raise it in the pull request or with the architects before writing code. A rule
is changed by an Architecture Decision Record (ADR) in `docs/adr/`, never silently.

## 1. Product scope and business rules
A web application that turns the unified Excel submittal logs of every Innovo project into one live register and
dashboard for construction **submittals** (Shop Drawings and Material submittals, plus As Built drawings):
register → submit → consultant review → approve / revise and resubmit → report. It serves **all projects** (portfolio
and per-project views) and is never hard-wired to one project.

The full business rules live in [`docs/05-unified-template-brief.md`](docs/05-unified-template-brief.md) (the source of
truth for templates, codes and KPI rules). The ones every developer must know:

- Each project has one Shop Drawing (SD), one Material Submittal (MS) and one As Built (AB) log, synced from SharePoint
  (manual upload as fallback). The project is identified by the **Project Code cell (C4)**, never by the file name.
- Only the **latest revision (`L`)** of each Submittal Ref. No. is counted; superseded (`S`) and terminated (`X`, code
  TR) rows are excluded. Exception: **monthly progress** counts every revision, as the template's Dashboard does.
- Consultant codes **A B C D E TR**; calculated statuses **UR** (submitted, no code) and **NS** (planned, not
  submitted). Numeric codes map 1→A 2→B 3→C 4→E (also "Code n" variants).
- **Approved = A + B**, **Revise / Rejected = C + D**, approval rate = Approved ÷ all latest rows including NS and E.
- Review days are **per project** (Rev 0 = cell I4, resubmission = I5), never constants.
- **Overdue Days is read from the Excel as-is**; the UI shows the file's last-saved time next to it.
- **Excel is the master record.** Only the Technical Manager (`submittal:correct`) may correct log data in the app:
  field-level, audited correction overrides with a required reason, reconciled on every sync (ADR-0012). No rows or
  revisions are created in the app and nothing is written back to SharePoint. `ALLOW_LOG_EDITS` is the kill switch.
- **Legacy logs** of projects that have not switched to the unified templates are imported by a transitional legacy
  importer (ADR-0011).
- **Issues** (Area of Concern, Impact Log) and lessons learned are managed in the app, company-wide (ADR-0017).
- **Month-end reports are frozen snapshots**, closed manually by an admin (ADR-0010).
- **Percentages only in summaries:** dashboards and summary tiles show % first with the count as secondary text;
  detailed tabs show counts and raw values as in Excel. Every rate comes from `packages/domain`.
- No MEP logs.

Decision references such as D41 or Q8 in code and documents are requirement IDs of the product backlog.

## 2. Tech stack (ADR-0001)
- Monorepo: **pnpm workspaces + Turborepo**, TypeScript `strict` everywhere.
- `apps/api`: **NestJS** + **Prisma** + **PostgreSQL**; background jobs with **pg-boss** (queue inside PostgreSQL, no
  Redis).
- `apps/web`: **Next.js (App Router)** + **TanStack Query** + **Tailwind** using the brand tokens.
- `packages/contracts`: **Zod** schemas, the single source of truth for API shapes (OpenAPI is generated from them).
- `packages/domain`: pure business rules (KPIs, L/S/X, statuses, corrections, snapshots), shared by the mock API and
  the backend.
- `packages/ui`: design system (tokens and components) built from the branding guide.
- `packages/importer`: Excel (.xlsx) → validated domain records, pure (no database access); columns are found by header
  text through a mapping profile per template version (ADR-0007).
- Log files arrive through a `SourceFilesPort`: the `sharepoint` adapter (Microsoft Graph, `SHAREPOINT_AUTH=delegated|app`)
  or manual upload (ADR-0008).
- Stored files (attachments, photos, uploaded logs) go through a `StoragePort`: `local` disk or `azure-blob`, chosen by
  environment variable.
- Authentication: **local accounts only, no SSO** (ADR-0013). An admin creates each user with an `@innovogroup.com`
  address (`ALLOWED_EMAIL_DOMAIN`); the system generates a random password shown once; the user changes it at first
  sign-in.
- **No e-mail:** the application sends no mail and needs no SMTP server. Notices (failed or held syncs, months awaiting
  close, overdue items) are shown in the app.
- Tests: **Vitest** (unit), **Supertest** (API integration against real PostgreSQL via Testcontainers), **Playwright**
  (end-to-end).

## 2b. Deployment portability (ADR-0002, ADR-0018)
Production runs on Azure; a single Linux VM with Docker remains a supported fallback. The code must stay portable:
- Everything ships as **Docker images** (web, api; the worker uses the api image). The only required external service is
  **PostgreSQL**.
- **No cloud-specific SDK outside an adapter.** Azure Blob, Microsoft Graph (SharePoint) and similar live only in
  `infrastructure/` adapters behind ports, switched by environment variables.
- All configuration through validated environment variables (`.env.example` documents every one). No hard-coded hosts,
  paths or URLs.
- Never assume internet access from the server: no runtime CDN fonts or scripts, bundle them. SharePoint sync needs
  outbound HTTPS to `graph.microsoft.com` and `login.microsoftonline.com` only; without it (`SHAREPOINT_ENABLED=false`)
  manual upload still works.

## 3. Repository layout
```
apps/
  api/src/modules/<module>/        # one folder per bounded context (external systems: modules/integrations/<system>/)
      domain/          # entities, value objects, rules: pure TypeScript, no Nest, no Prisma
      application/     # use cases (one class per use case), ports (interfaces)
      infrastructure/  # Prisma repositories, storage adapters: implements ports
      http/            # controllers + DTO mapping only, no business logic
      <module>.module.ts
      index.ts         # the ONLY file other modules may import
  web/src/
      app/             # routes only, thin
      features/<feature>/  # components, hooks and API calls of one feature
      shared/          # cross-feature helpers (no feature imports here)
      shared/api/      # ApiClient interface + hooks base: the ONLY place that talks to an API
      mocks/           # MSW mock API (demo mode), same contracts as the real API
packages/contracts | ui | domain | importer | config
docs/  infra/  scripts/  e2e/
```

## 4. Architecture rules (enforced by dependency-cruiser and ESLint in CI)
1. Dependency direction inside a module: `http → application → domain`; `infrastructure → application/domain`.
   **Domain imports nothing** outside itself.
2. Modules talk to each other **only** through the other module's `index.ts` (public API) or domain events. Never reach
   into another module's folders. The allowed module graph is data in `apps/api/arch-rules.cjs`.
3. Web `features/*` never import from another feature. Shared code goes to `shared/` or `packages/ui`.
4. All request and response shapes come from `packages/contracts`. No hand-written duplicate types.
5. No business rules in controllers, React components or SQL. Rules live in `domain/`.
6. KPIs (approval rate, overdue, late vs plan, monthly progress, …) and the L/S/X and status rules are computed in
   **one place**: `packages/domain`, used by the mock API and by the backend. The UI never recomputes them.

   6b. Web code never calls `fetch` directly, only through `src/shared/api` (so switching mock → live is one setting).
7. Every project-specific value (locations, categories, material items, disciplines, status codes, review days,
   targets, mapping profiles) is **data**, configured per project or per template version: never a hard-coded constant
   and never a branch on the project code.
8. Size limits: files ≤ 300 lines, functions ≤ 40 lines. Split before exceeding them.
9. No `any`, no `// @ts-ignore`, and no disabled lint rule without an ADR reference in a comment.

## 5. Code quality
- Names follow the business language of `docs/05-unified-template-brief.md` (Submittal, Revision, RevisionState,
  LogType, Discipline, Category, MaterialItem, Location, ConsultantCode, Status, …).
- Each use case: input validated with Zod → domain call → repository port → returns a contract type.
- Errors: typed domain errors, mapped to HTTP (RFC 7807 problem+json) in one exception filter. Never
  `throw new Error("...")` for a business case.
- Database: migrations only through Prisma migrate; never edit an applied migration. Migrations are forward-only and
  backward compatible with the previous release (expand / contract), because a rollback only swaps images. A new table
  needs row-level security and grants (ADR-0019; the schema test fails without them).
- Tests are required for every change: domain rules (unit), each endpoint (integration), each user-facing flow
  (end-to-end happy path).
- Accessibility: WCAG 2.1 AA; every screen works at 360 px width. The UI is **English only** (ADR-0004); still prefer
  logical CSS properties.
- Security: parameterised SQL only (Prisma or `Prisma.sql` tagged templates); every route declares its access level;
  no secrets in code, logs or images.

## 6. Workflow
### Branches and commits
- `main` is always releasable. Work happens on short-lived branches named `<area>/<ticket>-<slug>`, for example
  `api/b2-sync-holds` or `web/f3-register-filters`.
- Commits follow **Conventional Commits**: `type(scope): summary`, with types `feat`, `fix`, `docs`, `chore`,
  `refactor`, `test`, `ci`, `perf` and the module, app or package as scope (`feat(submittals): …`). A breaking change
  carries `!` / `BREAKING CHANGE:` and needs an ADR.
- Pull requests are squash-merged; the branch is deleted after the merge.

### Pull request checklist
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm arch:check` pass for the affected packages.
- [ ] Tests added or updated (unit for rules, integration for endpoints, e2e for user flows).
- [ ] Contract changes (`packages/contracts`) and schema changes (`apps/api/prisma`) were designed and reviewed
      **before** the implementation, and are approved by the architects (enforced by CODEOWNERS).
- [ ] Migrations are expand / contract compatible with the previous release; new tables have RLS and grants.
- [ ] No hard-coded project values, no cross-module or cross-feature imports, no logic in controllers or components.
- [ ] `docs/02-architecture.md` and the diagrams are updated if a module, queue or external dependency was added.
- [ ] An ADR is added (`docs/adr/`, template `0000-template.md`) for a decision other developers need to know.
- [ ] Screenshots for UI changes; no secrets, credentials or source Excel files in the diff.

### Code owners and reviews
`.github/CODEOWNERS` assigns reviewers per path: architecture (module boundaries, ADRs, `packages/domain`), API
contracts, database schema and migrations, infrastructure and CI, authentication. Every pull request needs one approving
review, including a code owner for owned paths, and all CI checks green.

### Releases
SemVer tags `v<major>.<minor>.<patch>` on a `main` commit trigger the release workflow; deployment to Azure is a separate,
approved run of the deploy workflow. See [docs/architecture/deployment.md](docs/architecture/deployment.md).

## 7. Commands
```
pnpm i                 # install (also generates the Prisma client)
pnpm dev               # local PostgreSQL + migrations + API + worker + web app
pnpm dev:api           # database + API + worker, no web
pnpm dev:web           # web app on the mock API only
pnpm lint | typecheck | test | test:e2e
pnpm arch:check        # dependency-cruiser boundary check
pnpm db:migrate        # prisma migrate dev
pnpm db:seed           # reference data + first admin (password printed once)
pnpm --filter @innovo/api test:int           # API integration tests (real PostgreSQL)
pnpm --filter @innovo/web test:contract:live # contract suite against the real API
```
