# Operations — Azure infrastructure, CI/CD, DR & backup, monitoring & logging (test plan)

Owner: DevOps, 26 Nov 2026. Scope (test plan): Azure infrastructure, CI/CD pipeline, disaster recovery and backup, monitoring and logging, monitoring and logging validation.
Scope: static review of `infra/azure/**`, `.github/**` and `docs/ops/**`, plus local evidence from a production-mode build ("laptop"). Everything that needs the real subscription is scripted and marked **run on Azure**. There is no Azure environment and no GitHub repository yet (no `git remote`), so nothing in this file was executed on Azure or GitHub. The Bicep was reviewed by reading; the CI `infra` job compiles it (`az bicep build`) on the first PR.
Decisions used: D58 (Azure), D62 (no e-mail from the app), D64 (DR level), ADR-0018, ADR-0019.

## Summary
| Area | Applicable | Result |
|---|---|---|
| Azure Infrastructure | Yes | Reviewed; fits the load (D66: at most 50 concurrent users; one replica per app carries it, max 2). Zone-redundant environment and GZRS storage since 26 Nov. Estimated **~USD 210–370 / month** in UAE North. Optional: NSG / WAF, staging |
| CI/CD Pipeline | Yes | Complete design: PR checks, releases from `v*` tags only with SBOM + provenance, approved OIDC deployment with automatic app rollback. **Not run yet** (no GitHub repo); the first PR on the company repo is the bring-up |
| Disaster Recovery & Backup | Yes | D64 in Bicep: PITR 30 days, geo-redundant backup to UAE Central, no HA; Blob GZRS + soft delete + versioning. Runbook has in-region restore, file restore, geo-restore and storage failover. Drill on Azure: go-live step 15 (database drill: `docs/testing/database/`) |
| Monitoring & Logging | Yes | 18 metric + 5 log alerts e-mailed by Azure Monitor, workbook, KQL for request tracing / audit / security; no Application Insights SDK |
| Monitoring & Logging Validation | Partly | Laptop: log format, request-id tracing, redaction and error correlation verified on 26 production-mode log lines. On Azure: `azure-monitoring-check.sh` (go-live step 16) |

## 1. Azure Infrastructure review
Templates: `infra/azure/main.bicep` + `modules/` (network, environment, postgres, storage, apps, jobs, key-vault, monitoring, log-alerts, availability). One resource group in **UAE North**, all as code. Secrets arrive only as `@secure()` parameters and never appear in outputs (outputs are names, FQDNs, ids and the domain verification id).

### 1.1 Networking
| Item | Design | Assessment |
|---|---|---|
| VNet | `10.40.0.0/16`; subnet `apps` /23 (delegated to Container Apps, Storage service endpoint), `postgres` /28 (delegated) | OK; /23 is the recommended size for a workload-profiles environment (minimum /27). Must not overlap company / VPN ranges |
| Public surface | only the **web** app (HTTPS, HTTP redirected, TLS 1.2+, free managed certificate); optional IP allow-list `allowedIpRanges` | OK. The api has **internal ingress only**; the worker has none |
| PostgreSQL | private access (VNet integration + private DNS zone), `publicNetworkAccess: Disabled`, TLS required | OK |
| Storage | `defaultAction: Deny` except the apps subnet, no anonymous access, HTTPS only, TLS 1.2 | OK; portal access needs a temporary IP rule (runbook) |
| Client IP | `TRUST_PROXY` = apps subnet + loopback (security review I1); go-live step 8b checks it | OK |
| Outbound | Azure default outbound; SharePoint sync needs `graph.microsoft.com` + `login.microsoftonline.com` | Acceptable; egress filtering (Azure Firewall, ~USD 900+/month) is out of proportion |
| Not present | NSGs on the subnets; WAF | Optional hardening: an NSG on `apps` (inbound 443 only); a WAF (Front Door or Application Gateway WAF v2) if IT requires one. The app already rate-limits sign-in and checks CSRF / origin |

### 1.2 Compute sizing
| App | Size | Replicas | Scale rule | Note |
|---|---|---|---|---|
| web | 0.5 vCPU / 1 GiB | 1–2 | 100 concurrent requests | Next.js server + `/api` proxy |
| api | 1 vCPU / 2 GiB | 1–2 | 50 concurrent requests | photo re-encoding up to ~200 MB per decode (ADR-0016); largest request body 50 MB (`UPLOAD_MAX_MB`) |
| worker | 1 vCPU / 2 GiB | exactly 1 | — | pg-boss schedules (SharePoint poll, notices); Excel imports (SheetJS reads the whole workbook in memory: up to 15 MB files, 200 MB unpacked), so it stays at 2 GiB until measured (tip 1) |
| jobs | migrate 0.5 vCPU / 1 GiB; db-roles 0.25 vCPU / 0.5 GiB | per run | — | db-roles only at go-live / rotation |
| PostgreSQL | Burstable **B2s** (2 vCores, 4 GiB), 32 GiB auto-grow | 1, no HA (D64) | — | the `pg-cpu-credits` alert signals when to move to General Purpose `Standard_D2ds_v5` |
Sized for **at most 50 concurrent users** (owner decision D66). With think time that is roughly 5–15 requests in flight at peak, well below one replica's scale threshold (api 50, web 100 concurrent requests). One replica of each app carries the load; `apiMaxReplicas` / `webMaxReplicas` = 2 is the burst headroom (a big export, many dashboards at 9:00). A rollout starts the new revision next to the old one, so it does not use that headroom. The performance test results (`docs/testing/performance/`) confirm or correct this. Every app has liveness and readiness probes (`/api/health`, `/api/ready`, `/healthz`). The environment is **zone redundant** (`zoneRedundant = true`, no extra charge, set at creation): replicas are spread over the UAE North zones, and a zone loss reschedules them in another zone. PostgreSQL runs in one zone (no HA).

### 1.3 Storage
Blob storage: StorageV2 Hot, **GZRS** (three zones of UAE North plus an asynchronous copy in UAE Central, D64), private container `submittals` (attachments, photos, uploaded Excel files). Soft delete 30 days for blobs and containers. **Versioning** is on, with a lifecycle rule that removes previous versions after 30 days. Defender malware scanning on upload is optional (`enableMalwareScanning`). The app's adapter uses shared-key access, with the connection string stored as a secret; managed-identity access would need an adapter change (accepted, README).

### 1.4 Security of the infrastructure
- The deploy workflow signs in with **OIDC** (federated credential, subject `environment:production`); there is no Azure secret in GitHub.
- Secrets are Container Apps secrets (default) or an RBAC Key Vault (`keyVaultName`, user-assigned identity).
- Four database logins (ADR-0019). Runtime containers never get the admin or migrator login. The `db-roles` job, which holds the admin password, is deleted after go-live (checklist 11b).
- Images come from private GHCR with a `read:packages` token; base images are pinned by digest; CI runs a Trivy scan.
- Log Analytics access is limited to the team (request lines hold user ids; no e-mail addresses in production).
- Diagnostic settings send PostgreSQL logs and Blob write / delete logs to the workspace.

### 1.5 Scaling
- Out: HTTP concurrency rules on web and api, 1–2 replicas (`webMaxReplicas` / `apiMaxReplicas`, default 2 for D66; raise them if the user limit grows). The worker stays at 1 replica by design (schedules must not run twice).
- Up: app CPU / memory in `apps.bicep`; PostgreSQL SKU and storage are parameters (a SKU change restarts the server for a few minutes; storage only grows).
- Signals: the CPU, memory, connections and CPU-credit alerts and the workbook.

### 1.6 Monthly cost estimate (UAE North, pay-as-you-go list prices in USD, no enterprise discount)
Assumptions:
- 730 h per month, one production environment, at most 50 concurrent users (D66).
- web and api active about 30% of the time, idle otherwise; worker counted as always active.
- Database under 5 GB, 100–500 GB of files, 1–3 GB of logs per month.
- UAE North prices about 10–20% above US list prices.
**Estimate only.** Confirm with the Azure Pricing Calculator for the subscription's offer before go-live.
| Item | Basis | USD / month |
|---|---|---|
| Container Apps (Consumption) | api + worker 1 vCPU / 2 GiB, web 0.5 vCPU / 1 GiB at min 1 replica (max 2, a second replica is billed only while it runs); active vCPU 0.000024 / s, idle 0.000003 / s, memory 0.000003 / GiB-s; zone redundancy free | 130–230 |
| PostgreSQL Flexible B2s | compute + 32 GiB storage | 60–80 |
| PostgreSQL backups | PITR within the free allowance; the geo-redundant copy is billed | 3–10 |
| Blob storage GZRS Hot | 100–500 GB + versions / soft-deleted data + geo-replication transfer + transactions | 8–30 |
| Log Analytics | 1–3 GB (within the free 5 GB / month), 30-day retention included | 0–5 |
| Azure Monitor alerts | 18 metric (~0.10 each) + 5 log alerts at 5 min (~1.50 each); e-mails free up to 1,000 / month | ~10 |
| DNS zone, VNet, certificate, outbound data | DNS zone ~0.50; first 100 GB egress free | 1–5 |
| Optional: availability test | 3 locations every 15 min | ~10 |
| Optional: Defender for Storage | per account + per GB scanned | 10 + 0.15 / GB |
| **Total (production, without optional items)** | | **~210–370** |

### 1.7 Optimisation tips
1. Worker at 0.5 vCPU / 1 GiB: **not yet**. Imports parse the whole workbook in memory. After go-live, read the worker's memory peak during the largest real SD / MS import (workbook memory chart). If it stays below ~60 % of 1 GiB, set the worker to 0.5 vCPU / 1 GiB (saves ~USD 35–40 / month). Otherwise keep 2 GiB. PostgreSQL stays B2s: B1ms (2 GiB) is too small for the RLS queries, KPI views and connection pools.
2. PostgreSQL reserved capacity does not cover Burstable. After a move to General Purpose, a 1-year reservation saves roughly a third. Check whether the company's savings plan covers Container Apps.
3. Keep `logBlobReads = false`. If log ingestion grows, drop health-probe request lines with a workspace transformation, and replace the `AllMetrics` diagnostic export with metric tiles (platform metrics are free).
4. A lifecycle rule moving files older than 180 days to Cool (cheaper storage, dearer reads).
5. A staging copy on B1ms with `minReplicas 0`; stop the PostgreSQL server when idle (up to 7 days at a time).
6. Keep the availability test off while the web app is behind an IP allow-list.

## 2. CI/CD Pipeline review
Files: `.github/workflows/ci.yml`, `release.yml`, `deploy-azure.yml`, `.github/dependabot.yml`, `.github/CODEOWNERS`, `infra/azure/deploy.sh`. Settings: `docs/testing/design/scm.md` §6–7 and go-live checklist step 4.
| Stage | Trigger | What runs |
|---|---|---|
| CI (21 Dec 2026) | every PR, push to `main`, called by Release; a newer push cancels the older run of a PR only | **Lint, typecheck, unit, architecture** (pnpm cache, `--frozen-lockfile`, `pnpm lint`, `typecheck`, `test`, `arch:check`, each reported even when an earlier one failed); **Dependency audit (production, high and critical)** (`pnpm audit --prod --audit-level high`, own job); **API integration** (real PostgreSQL via Testcontainers, never the embedded fallback in CI); **Real app in the browser (contract + e2e)** (contract suite, then `e2e/app.spec.ts` and `e2e/pages.spec.ts` on the real app, axe results kept on every run); **Docker images build + smoke test** + Trivy; **Bicep, shell and workflow lint** (`az bicep build` with Bicep v0.49.2, ShellCheck of every tracked `*.sh`, actionlint) |
| Nightly | 01:00 UTC, on demand | every page in Chromium, Firefox and WebKit; response-time budgets (ADR-0029 / ADR-0030, 20 projects) and the API contract suite; an issue is opened when the night fails |
| Release | push of tag `v*` | guard (tag on `main`) → CI again → push `api` / `web` to GHCR (`vX.Y.Z` + `sha-<short>`) with **SBOM + provenance (mode=max)** → smoke test and Trivy scan of the pushed images → GitHub release with the deploy bundle, offline image archive and `SHA256SUMS` |
| Deploy to Azure | manual, input = tag | environment `production` (**required reviewers**, `v*` tags only) → tag format + a published GitHub release for the tag + both images exist → **OIDC** `azure/login` → `deploy.sh`: migrate job (stops on failure, nothing changed) → api → worker → web → ready revisions → `GET /api/ready` → on failure **puts the previous images back** → optional read-only smoke (Viewer account; fails when only some of its settings are given) |

Controls:
- Actions are pinned by commit SHA and every checkout drops its token (`persist-credentials: false`); the default `GITHUB_TOKEN` is read-only, and `packages: write` / `id-token: write` are granted only where needed.
- Concurrency groups (no two deploys at once) and timeouts on every job.
- Dependabot runs weekly for npm (pnpm workspace, minor + patch grouped, majors separate, `xlsx` ignored as a CDN tarball), Docker, compose and actions.
- The production dependency audit gates every PR. SheetJS is pinned by URL + lockfile integrity and reviewed by hand.
- CODEOWNERS review plus 5 required checks on `main`; `v*` tags are immutable.

Approvals: a PR needs 1 approval including a code owner. A deployment needs an environment reviewer who is not the person who started the run.

Rollback: deploy the previous tag (images only, about 10 minutes). Migrations are forward-only and must be expand / contract compatible with the previous release. A damaging migration means a point-in-time restore plus the previous tag (runbook).

| Proven | Untested (first run on GitHub / Azure) |
|---|---|
| The commands the CI jobs run are the team's gate before every task (CONTRIBUTING.md §6) | No workflow has run on GitHub (no repository): caching, Testcontainers on the runner, Trivy, audit, release publishing, environment approval |
| Workflow and script logic reviewed (26 Nov) | `az bicep build` of the 26 Nov Bicep changes (no Bicep CLI on the laptop; the CI `infra` job compiles them) |
| OIDC design: no Azure secret exists anywhere | OIDC federation, `deploy.sh` and its automatic rollback on Container Apps, production smoke |

Recommendations:
1. Make the first PR on the company repository a pipeline bring-up.
2. Add `gh attestation verify` for both images in the deploy job; the provenance exists but nothing checks it at deploy time.
3. Run `az deployment group what-if` before every manual infrastructure run.
4. Add a staging environment when the budget allows. Today a release goes from CI to production, behind the approval and the smoke test.

## 3. Disaster Recovery & Backup (infrastructure side; database restore drill: `docs/testing/database/`)
Owner decision **D64**: geo-redundant backup on, PITR 30 days, no HA, Blob soft delete + versioning; files GZRS, environment zone-redundant (26 Nov).

| Item | Implementation |
|---|---|
| PostgreSQL PITR | `postgresBackupRetentionDays = 30` (any second within 30 days, restored to a new server) |
| PostgreSQL geo-redundant backup | `postgresGeoRedundantBackup = true` (default, and explicit in `main.example.bicepparam`); copy in the paired region **UAE Central**; fixed at server creation, so on from run 1. Offered on Burstable (HA is the feature Burstable lacks); if Azure refused it, run 1 would fail at the server and the decision would go back to the owner |
| HA | none (`highAvailability: Disabled`), accepted in D64 |
| Blob | GZRS; soft delete 30 days (blobs + containers); versioning; lifecycle rule `delete-old-versions` after 30 days |
| Apps | zone-redundant Container Apps environment; images by tag in GHCR |
| Rebuild | the whole stack is code (Bicep + GHCR images + secrets from the company vault) |

| Scenario | Recovery | RPO | RTO |
|---|---|---|---|
| Bad release | Deploy the previous tag (automatic on a failed health check) | 0 | ~10 min |
| Data damaged (mistake, bad migration) | PITR to a new server, re-point the apps (runbook) | minutes | ~1 h |
| File deleted / overwritten | undelete, or copy back the previous version (runbook) | 0 | minutes |
| Zone failure | apps and storage continue in the other zones; PostgreSQL returns when the zone recovers, or PITR into another zone | minutes | ~1 h (database) |
| Region failure (UAE North) | geo-restore PostgreSQL + full stack in UAE Central; storage account failover + server-side copy (runbook "Geo-restore") | database ≤ ~1 h, files typically < 15 min | a few hours |

Residual risks:
- **UAE Central is an access-restricted region.** IT must request access for the subscription before it is needed (it-handoff item 11, checklist step 15), and Container Apps availability there must be confirmed.
- GZRS replication is asynchronous, so the last minutes of uploads may be missing after a failover.

Run on Azure: go-live step 15 (geo-redundancy `Enabled`, GZRS, versioning, zone-redundant environment, timed test PITR = measured in-region RTO) and a yearly geo-restore rehearsal in a throw-away resource group.

## 4. Monitoring & Logging
Details and all queries: `docs/ops/monitoring.md`. Bicep: `modules/monitoring.bicep`, `log-alerts.bicep`, `availability.bicep`; KQL in `infra/azure/monitoring/alerts/`; workbook `infra/azure/monitoring/workbook.json`.
- **Logs.** api and worker write pino JSON lines to stdout → `ContainerAppConsoleLogs_CL`. Each request gets one line (`requestId`, `method`, `path` without query string, `status`, `durationMs`, `userId`); error lines carry `err.type` / `message` / `stack` and the request id. Platform events go to `ContainerAppSystemLogs_CL`; PostgreSQL server log and Blob write / delete logs arrive through diagnostic settings. Retention is 30 days.
- **Alerts.** Action group `<prefix>-alerts` e-mails `monitoring.alertEmails` (the owner admin). **Azure Monitor sends the e-mails; the app sends none** (D62).
  - Metric: web / api 5xx; restarts, CPU and memory per app; PostgreSQL alive, CPU, storage, connections, failed connections, CPU credits; Blob availability.
  - Log (every 5 min over 15 min): api 5xx share, readiness / probe failures, failed sign-ins + 429, `permission denied` / RLS refusals, error lines.
  - Optional outside-in availability test of `/api/ready` from 3 Azure locations.
- **Workbook** `<prefix> operations`: requests by status class, p50 / p95 / p99, slowest routes, errors, sign-in failures, replica events, app CPU / memory / replicas / restarts, PostgreSQL metrics and errors, Blob availability and deletes.
- **Tracing.** The web error page shows the API's `x-request-id`; one KQL query returns every line of that request.
- **Audit and security events.** `audit_log` (append-only) and `login_attempts` in PostgreSQL (read-only SQL in monitoring.md); KQL for 401 / 403 / 423 / 429, RLS refusals, failed database logins and Blob deletes.
- **Application Insights.** Not added to the app: it would need an OpenTelemetry SDK, which means new dependencies and an ADR. The JSON request log plus platform metrics cover request telemetry. Only the optional availability test uses an Application Insights resource (no SDK).

## 5. Monitoring & Logging Validation
Evidence: `docs/testing/operations/evidence/api-log-production-mode.jsonl`. These are 26 lines from the api running with `NODE_ENV=production` on the laptop on 25 Nov 2026; host name and local paths are replaced by `<laptop>` / `<repo>`.

| Check | Evidence | Result |
|---|---|---|
| Every request is one JSON line with id, method, path, status, duration | 17 lines `msg = "request"`; statuses 200, 204, 401, 422, 429, 500, 503 | Pass |
| A caller-supplied `x-request-id` is kept | `ops-trace-0001` on a `POST /api/auth/login` 401 | Pass |
| `userId` only on signed-in requests | present on `/api/me`, change-password, logout; absent on login and the 401 on `/api/projects` | Pass |
| No secrets / personal data | 0 matches for e-mail addresses, `password`, cookie, authorization, CSRF; no request bodies or query strings | Pass |
| Rate limiting is visible | `warn` "sign-in rate limit reached" + the 429 line with the same request id | Pass |
| Errors link to their request | database stopped: `/api/ready` 503; the `error` line (Prisma `P1001`) and the 500 line share `requestId c88da242-…` | Pass |
| Background job errors are logged | `error` line with `context = "Jobs"` | Pass |
| Alert / workbook KQL match the log fields | queries use only `msg`, `path`, `status`, `level`, `requestId`, `userId`, `err.*` | Pass by reading; not executed (no workspace) |
| Alerts fire and e-mail; data reaches Log Analytics; no addresses in 24 h of logs | `bash docs/testing/operations/azure-monitoring-check.sh <rg> https://<site>` (rule counts, 31 traced lines, redaction), then the sign-in alert e-mail and action-group Test by hand | **Run on Azure** (go-live step 16) |
