# Source Code Management (SCM) strategy

Review scope (test plan): "Source Code Management — define/review SCM strategy, repo structure, branching model, versioning, PR
policies, and governance". Owner: architect, 25 Nov 2026. Decision D58: code hosting + CI = a **private company
GitHub repository** (ADR-0018).

**State today (verified):** the repository is local (`git remote -v` is empty); 44 commits; branch `main` plus role
branches; no `v*` tag yet (tags `demo-ready`, `demo-round2`, `demo-safe` are demo markers); `.github/CODEOWNERS` added 26 Nov.
Everything below is applied when the GitHub repository is created (go-live checklist step 4).

## 1. Repository layout (monorepo, pnpm workspaces + Turborepo; CONTRIBUTING.md §3)
```
apps/api        NestJS API + worker (one image)      apps/web     Next.js web app (one image)
packages/       contracts | domain | importer | ui | config
infra/azure/    Bicep (main.bicep + modules/)        docker/      entrypoints
.github/        workflows (ci, release, deploy-azure), dependabot.yml
docs/           architecture, ADRs, ops runbook, API conventions, data, test and review evidence (docs/testing)
e2e/            Playwright suites                    scripts/     ci, db, ops, perf helpers
```
Never committed (`.gitignore`): `.env*` (except `.env.example`), raw source Excel / HTML / photos under `source-data/`,
`backups/`, `var/` (local storage), build output, test reports. Images are built with `.dockerignore` excluding the same.

## 2. Branching model — trunk based, short-lived branches
- `main` is the only long-lived branch and is always releasable (CI green on every push, `ci.yml`).
- Work branches: `<role>/<task-id>-<slug>` (CONTRIBUTING.md §6), e.g. `be/b2-sync-holds`; one task, merged within days;
  rebased or merged from `main` before review.
- Hotfix: branch from `main`, PR, tag a patch release (`v1.0.1`); no release branches.
- Merge method: **squash merge** (one Conventional Commit per PR on `main`); delete the branch after merge.

## 3. Commits
Conventional Commits `type(scope): summary` (types `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `perf`;
scope = module, app or package, e.g. `feat(submittals): …`). Current history follows it (18 `feat:`, 6 `docs:`, 4 `fix:`,
scoped `feat(web)`, `feat(api)` …). Breaking changes carry `!` / `BREAKING CHANGE:` and need an ADR (API: `/api/v2`).

## 4. Versioning and releases
- **SemVer tags `v<major>.<minor>.<patch>`** on a `main` commit; `release.yml` refuses a tag that is not on `main` (job
  `guard`), runs CI again, pushes `ghcr.io/<org>/innovo-submittals-{api,web}:<tag>` and `:sha-<short>` with SBOM and
  provenance, smoke-tests the pushed images and publishes a GitHub release with the deployment bundle and offline images.
- Major = breaking API / data migration that needs coordinated steps; minor = features; patch = fixes.
- Deployment is a separate, approved step (`deploy-azure.yml`, `workflow_dispatch` with the tag); an older tag = rollback.
- Package versions in `package.json` stay `0.1.0` (private workspace packages, not published); the release tag is the
  product version.

## 5. Pull-request policy
- Every change to `main` goes through a PR; required: **all CI jobs green** (`verify`, `integration`, `e2e`, `images`,
  `infra`), **1 approving review**, **review by CODEOWNERS** for owned paths, conversations resolved, branch up to date.
- PR description: what, why, screenshots (UI), test evidence (Definition of Done, CONTRIBUTING.md §6).
- Contracts (`packages/contracts`) and schema (`apps/api/prisma`) changes need the architect's approval (CONTRIBUTING.md §6),
  enforced by CODEOWNERS below.
- Dependabot PRs (weekly: Docker base-image digests, docker-compose, GitHub Actions — `.github/dependabot.yml`) follow
  the same rules.

## 6. CODEOWNERS (`.github/CODEOWNERS`, added 26 Nov; devops owns `.github/**`)
Replace the team names with the GitHub teams of the company organisation.
```
*                                   <org>/submittals-maintainers
/docs/02-architecture.md            <org>/submittals-architects
/docs/adr/                          <org>/submittals-architects
/packages/domain/                   <org>/submittals-architects
/apps/api/arch-rules.cjs            <org>/submittals-architects
/.dependency-cruiser.cjs            <org>/submittals-architects
/packages/contracts/                <org>/submittals-api <org>/submittals-architects
/apps/api/prisma/                   <org>/submittals-database <org>/submittals-architects
/apps/api/src/database/             <org>/submittals-database
/infra/                             <org>/submittals-devops
/.github/                           <org>/submittals-devops
/docker/  /docker-compose.prod.yml  <org>/submittals-devops
/apps/api/src/common/auth/          <org>/submittals-api <org>/submittals-security
```
(Write each team with a leading `@` in the real file.)

## 7. GitHub settings to apply (go-live checklist step 4)
| Setting | Value |
|---|---|
| Repository | private, in the company organisation; default branch `main`; squash merge only; auto-delete head branches |
| Branch ruleset `main` | require PR; 1 approval; dismiss stale approvals on new commits; require CODEOWNERS review; require conversation resolution; required status checks `Lint, typecheck, unit, architecture`, `API integration (PostgreSQL via Testcontainers)`, `Build + e2e (demo mode, part 1 of 3)` (and parts 2, 3), `Docker images build + smoke test`, `Bicep, shell and workflow lint`, strict (up to date); block force pushes and deletion; include administrators |
| Tag ruleset `v*` | only maintainers may create; block update and deletion (a release tag is immutable) |
| Environment `production` | required reviewers (≥ 1, not the person who started the run); deployment branches/tags: `v*` only; variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_NAME_PREFIX`, `HEALTH_URL`, `PUBLIC_URL`, optional `SMOKE_USER_EMAIL`, `SMOKE_PROJECT_CODE`; secret optional `SMOKE_USER_PASSWORD` (images are pulled with the built-in `GITHUB_TOKEN`; the Azure-side `read:packages` token is a Bicep parameter, not a GitHub secret) |
| Actions | allow GitHub-owned + pinned SHAs only; default `GITHUB_TOKEN` read-only (workflows request `packages: write` / `id-token: write` explicitly) |
| Security | secret scanning + push protection on; Dependabot alerts and security updates on; private vulnerability reporting on |
| Azure trust | federated credential subject `repo:<org>/<repo>:environment:production` (no Azure secret in GitHub) |

## 8. Governance
Ownership per path (CONTRIBUTING.md §6), ADRs for decisions, gates per phase: see `governance.md`.

## 9. Findings
| # | Severity | Finding | Action |
|---|---|---|---|
| S1 | Medium | Repository not yet on GitHub: branch protection, CODEOWNERS, environment approval and secret scanning do not exist yet. | `.github/CODEOWNERS` added 26 Nov (operations); apply §7 when the company repository is created (go-live checklist step 0 / 4). |
| S2 | Low — **closed 26 Nov** | Dependabot covers Docker, compose and Actions but not npm packages. | **Closed 26 Nov:** `npm` ecosystem entry (weekly, grouped minor + patch) and `pnpm audit --prod --audit-level high` in the required CI check. |
| S3 | Low | SheetJS is installed from `cdn.sheetjs.com` (`packages/importer/package.json`): outside the npm advisory feed. | Pinned by URL + lockfile integrity, ignored by Dependabot, reviewed by hand (26 Nov); vendor or mirror the tarball later; track SheetJS advisories manually (open finding S3 in the open review findings list). |
