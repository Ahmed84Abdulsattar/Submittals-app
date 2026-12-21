# ADR-0018: Azure deployment and GitHub release pipeline
- Status: Accepted
- Date: 2026-11-25
- Deciders: product owner (D58, 25 Nov 2026), architect; devops, backend, frontend and security engineers informed

## Context
ADR-0002 kept the target open (on-prem or Azure) and fixed "Docker images, PostgreSQL only, adapters by env var". D58
decides: production on **Azure** (Container Apps for web / api / worker, PostgreSQL Flexible Server, Blob storage); code in
a **private company GitHub repository**; GitHub Actions builds the images into GitHub's container registry on each
release and Azure pulls them. Everything for go-live must be ready before IT delivers. Constraints: the session and CSRF
cookies are SameSite=Strict, so the browser must see one origin; `NEXT_PUBLIC_*` are fixed at build time; the API
validates its whole environment before starting (ADR-0014); no secret may live in git or in an image; the runtime must
not connect as the schema owner (row-level security, D59 / ADR-0019).

## Options considered
1. **Where the browser reaches the API.** (a) Separate public api host + CORS: breaks SameSite=Strict, two certificates.
   (b) Container Apps path-based routing in the environment: preview only. (c) **Next.js forwards `/api/*` to the api app's
   internal name** (`http://<prefix>-api`, resolved inside the environment), api ingress internal-only. (d) web + api as
   two containers of one app (`localhost:4000`): couples scaling and revisions. Chosen: (c); same origin, api never public.
   The forward is the web's `/api/*` route handler reading `API_PROXY_TARGET` at run time, not a Next rewrite
   (rewrites are frozen into the standalone build), so one image serves every environment.
2. **Database networking.** (a) Public endpoint + firewall "allow Azure services": any Azure tenant's IPs pass the
   firewall. (b) **Private access** (VNet integration + private DNS zone). Chosen: (b); costs one VNet with two subnets.
3. **Secrets.** (a) Key Vault required. (b) **Container Apps secrets filled from `@secure()` Bicep parameters**, Key Vault
   optional (`keyVaultName`). Chosen: (b); IT's list stays short, Key Vault mode is one parameter away.
4. **Registry.** (a) Azure Container Registry. (b) **GHCR** (D58), Azure pulls with a `read:packages` token. Chosen: (b).
5. **Migrations.** (a) On api start-up (races between replicas, slow starts). (b) **A Container Apps Job `migrate`**
   (`prisma migrate deploy`, same api image) run by the deploy script before the apps change. Chosen: (b).
6. **Deploy identity.** (a) Service principal secret in GitHub. (b) **OIDC federated credential** bound to the GitHub
   environment `production` (with required reviewers). Chosen: (b); no Azure secret in GitHub.

## Decision
1. **Images** (multi-stage, `node:24-alpine`, non-root `node`, tini, code owned by root and read-only to the app user):
   base images pinned by digest (Dependabot bumps them). `apps/web/Dockerfile` (Next standalone, build args
   `NEXT_PUBLIC_API_MODE=live` + `INNOVO_RELEASE_BUILD=true`, no public source maps, no mock service worker; run time
   `API_PROXY_TARGET`, `WEB_ENFORCE_HTTPS`, probe `/healthz`) and `apps/api/Dockerfile` (one image: `api` default,
   `worker`, `migrate`, `db-roles`, `admin-create`, `admin-reset`, `sharepoint-check`, `clean-start`, via
   `docker/api-entrypoint.sh` over the operations CLI `dist/db.js`; production node_modules from
   `pnpm deploy --prod`; musl binaries of sharp, argon2 and Prisma's schema engine installed inside the build; psql for
   the role script). Build context = repo root, `.dockerignore` keeps `.env*`, `.git`, `source-data`, `var`, `backups` out.
2. **Pipeline.** `ci.yml` on every PR (+ called by the release): lint, typecheck, unit, arch:check; API integration with
   Testcontainers PostgreSQL; build + e2e in demo mode (`--workers=2`); both images built and smoke-tested
   (`scripts/ci/smoke-images.sh`: non-root, native modules, Prisma CLI, compiled CLIs, exit 78 without config, web
   answers), Trivy scan failing on fixable High / Critical; Bicep build, ShellCheck, actionlint. `release.yml` on a `v*` tag of a `main` commit: CI, build + push
   `ghcr.io/<owner>/innovo-submittals-{api,web}:<tag>` and `:sha-<short>` with SBOM and max provenance, smoke test of the
   pushed images, GitHub release with the deployment bundle and an offline `docker save` bundle. `deploy-azure.yml`
   (manual, environment approval, OIDC): `infra/azure/deploy.sh` = migrate job -> api -> worker -> web (new revision
   each) -> `/api/ready` through the public address -> automatic rollback of the images on failure.
3. **Azure** (`infra/azure/`, Bicep): VNet (apps /23, postgres /28), Log Analytics, Container Apps environment
   (workload profiles, Consumption), apps `<prefix>-web` (external HTTPS, optional custom domain with a free managed
   certificate, optional IP allow-list), `<prefix>-api` (internal ingress, liveness `/api/health`, readiness `/api/ready`), `<prefix>-worker`
   (no ingress, exactly 1 replica), job `<prefix>-migrate`; PostgreSQL 16 Burstable B2s, private access, TLS required,
   30-day backups, `pg_trgm` allow-listed; Storage account (ZRS, TLS 1.2, no anonymous access) with private container
   `submittals`, 30-day soft delete, reachable only from the apps subnet, optional Defender malware scanning on upload;
   optional Key Vault mode. `ALLOWED_ORIGINS` = the public origins; `TRUST_PROXY` = the Container Apps subnet + loopback (every proxy of the environment is trusted, so the real client
   IP comes out whatever the number of hops; a forged X-Forwarded-For prefix is never reached).
   **Database logins (ADR-0019):** api -> `innovo_api`, worker -> `innovo_worker`, migrate job -> `innovo_migrator`,
   each its own secret; the server admin only in the manual `db-roles` job (go-live, password rotation; deleted after
   go-live). The interactive admin-create / admin-reset ask for the migrator URL, so no runtime container holds it.
4. **Single-VM fallback** stays: `docker-compose.prod.yml` (postgres, db-roles, migrate, api, worker, web, Caddy with
   HTTPS; read-only containers, all capabilities dropped; the same four logins, the superuser only for db-roles and
   backups; API settings in `app.env`, database passwords only in the compose values file). Caddy routes `/api/*` straight
   to the api (`TRUST_PROXY=1`), limits bodies to 22 MB, sends HSTS.
5. **Rules.** Migrations are forward-only and backward compatible with the previous release (expand / contract), because
   a rollback only swaps images. admin-create and admin-reset run from an interactive terminal (`az containerapp exec`,
   `docker compose run`), never as a job, so a generated password never lands in central logs.

## Consequences
+ Go-live day is: infra deployment, one approved workflow run, one exec for the first admin (docs/ops/go-live-checklist.md).
+ No secret in git, in GitHub (except the built-in token) or in an image; secrets live in Container Apps (or Key Vault).
+ The same images run on Azure and on a single VM; moving later is env vars + a storage copy (ADR-0002 unchanged).
− Re-running the Bicep template must pass the currently deployed `imageTag` and every secret again.
− Four database passwords to keep and rotate (runbook); rotating a role password needs the db-roles job back for a run.
− `TRUST_PROXY` relies on every proxy having an address in the apps subnet and on the VNet range not overlapping client
  networks; the spoofing check (go-live step 8b) is repeated after any network change.
− Workflow actions and tool images are pinned by commit SHA / digest; Dependabot proposes the bumps (more PRs).
− The app does not act on malware-scan verdicts yet (Defender alerts only); blocking infected files is a later change.

## Amendment (2026-11-25, D62)
The app sends no e-mail: there are no SMTP settings, secrets or parameters in the Bicep, compose, runbook or IT hand-off,
and no e-mail step at go-live.

## Amendment (2026-12-17, ADR-0028)
The demo mode is removed. The web image has no build arguments for the API mode (`NEXT_PUBLIC_API_MODE`,
`INNOVO_RELEASE_BUILD` and the mock service worker are gone), and the CI step "build + e2e in demo mode" is replaced by
"Real app in the browser (contract + e2e)": the API contract suite and the browser checks on web, API, worker and
PostgreSQL. Branch protection names that check.
