# Azure infrastructure (ADR-0018)

Bicep for the production target chosen in D58: **Azure Container Apps + PostgreSQL Flexible Server + Blob storage**,
images from **GitHub Container Registry** built by `.github/workflows/release.yml`. Day-to-day operation:
[docs/ops/runbook.md](../../docs/ops/runbook.md); go-live order: [docs/ops/go-live-checklist.md](../../docs/ops/go-live-checklist.md).

| File | What |
|---|---|
| `main.bicep` | resource-group template, composes the modules |
| `main.example.bicepparam` | example parameters; secrets are read from environment variables, never written in the file |
| `modules/network.bicep` | VNet `<prefix>-vnet`: subnet `apps` (/23, Container Apps, Storage service endpoint) and `postgres` (/28, delegated) |
| `modules/environment.bicep` | Log Analytics `<prefix>-logs` (30 days) + Container Apps environment `<prefix>-env` (workload profiles, Consumption, zone redundant) |
| `modules/postgres.bicep` | PostgreSQL 16 `<prefix>-pg-<unique>`, Burstable B2s, private access only, TLS required, 30-day point-in-time restore, geo-redundant backup (D64), no HA, `pg_trgm` allowed |
| `modules/storage.bicep` | Storage account, private container `submittals`, soft delete 30 days, versioning (old versions removed after 30 days), TLS 1.2, GZRS, VNet-only, optional malware scanning |
| `modules/apps.bicep` | apps `<prefix>-web`, `<prefix>-api`, `<prefix>-worker`, managed certificate |
| `modules/jobs.bicep` | jobs `<prefix>-migrate` (every rollout) and `<prefix>-db-roles` (go-live / password rotation) |
| `modules/key-vault.bicep`, `modules/shared.bicep` | optional Key Vault mode; secret / identity / registry helpers; the `monitoringSettings` type |
| `modules/monitoring.bicep`, `modules/log-alerts.bicep` | action group `<prefix>-alerts` (e-mail), metric alerts, log alerts, diagnostic settings (PostgreSQL, Blob), workbook `<prefix> operations` |
| `modules/availability.bicep` | optional: Application Insights `<prefix>-appi` + standard test of `https://<site>/api/ready` |
| `monitoring/alerts/*.kql`, `monitoring/workbook.json` | the log-alert queries and the workbook (tokens `__API__` etc. are replaced at deployment) |
| `deploy.sh` | release rollout: migrate job, api, worker, web, health check, automatic rollback |

## Design choices
- **How the web reaches the API.** The browser only talks to the web app (one origin, so the SameSite=Strict session and
  CSRF cookies work). The web app's `/api/*` route handler streams each request to `API_PROXY_TARGET`, read at run time:
  `http://<prefix>-api` (Container Apps resolves an app of the same environment by its name; internal ingress, port
  80 -> 4000). The api app has **internal ingress only** (`allowInsecure: true` = plain HTTP inside the environment's
  VNet; the public hop is HTTPS, HTTP redirects to HTTPS, TLS 1.2+). If name resolution ever fails, set the web app's
  `API_PROXY_TARGET` to `http://` + the `apiInternalFqdn` output (one `az containerapp update --set-env-vars`).
- **Client IP.** `TRUST_PROXY` = the Container Apps subnet + `loopback` (default `10.40.0.0/23,loopback`, from
  `appsSubnetPrefix`; security review I1). Every proxy inside the environment (external ingress, web replicas, internal ingress)
  has an address in that subnet, so Express skips them from the right of X-Forwarded-For and returns the first outside
  address: the real client, however many hops there are. Addresses a client forges in front are never reached. A hop
  count would break silently if the chain changed (too high = client-chosen IP in the login throttle and audit log; too
  low = everyone shares the proxy IP). Keep `vnetAddressPrefix` outside the company / VPN ranges. Verified at go-live
  (checklist step 8b). The web app must never get a public endpoint that bypasses the ingress.
- **Database logins (ADR-0019).** Four logins: the server admin (only the `db-roles` job), `innovo_migrator` (owner of the
  schema; the `migrate` job and the interactive first-admin seed), `innovo_api` (api) and `innovo_worker` (worker), both
  members of `innovo_app` with DML only and row-level security. No runtime container gets the admin or migrator login.
  PostgreSQL has no public endpoint; only the VNet reaches it.
- **Secrets** are Container Apps secrets (per app / job), filled from `@secure()` parameters. Optional: `keyVaultName` = an
  existing RBAC-mode Key Vault in the resource group; the template writes the secrets into the vault and the apps read
  them through a user-assigned identity (needs Owner / User Access Administrator for the role assignment).
- **Storage** is reachable only from the Container Apps subnet (`restrictStorageToVnet`, service endpoint); the portal
  and Storage Explorer then need a temporary IP rule. Shared Key (connection string) is used by the app's adapter;
  rotate the key (runbook). Managed-identity access would need an adapter change.
- **Malware scanning (optional, `enableMalwareScanning`).** Microsoft Defender for Storage scans every uploaded blob
  (attachments, photos, Excel files) and writes the verdict as a blob index tag + a Defender alert; cost is per GB
  scanned, capped by `malwareScanningCapGBPerMonth`. The app does not read the verdict yet (uploads stay available);
  the security contact acts on Defender alerts. Needs the `Microsoft.Security` provider and Security Admin (or Owner).
- **Request size.** Container Apps ingress has no body limit setting; the API enforces its own (`UPLOAD_MAX_MB=50`, the
  largest request body; the importer refuses > 15 MB, attachments 50 MB, photos 5 MB). Login attempts are rate limited in the API (no ingress
  rate limiting exists in Container Apps).
- **Images** stay in GHCR (private). Container Apps pull with a GitHub token that has only `read:packages`.
- **The worker** runs one replica (schedules: SharePoint poll, month-end draft and freeze, register-index scan, nightly
  prunes; jobs: log sync, index rebuild, month close). It has no ingress. The code is safe with more replicas (a rollout
  already overlaps two; ADR-0014 A4), but a second one needs the memory and the `innovo_worker` connection limit below.
- **Backup and disaster recovery (D64).** PostgreSQL: point-in-time restore 30 days (`postgresBackupRetentionDays`)
  and a **geo-redundant backup** copy in the paired region UAE Central (`postgresGeoRedundantBackup = true`; it can
  only be chosen when the server is created, so it is on from run 1). No high-availability standby: Burstable does not
  offer it and D64 accepts the restore time instead. Targets: RPO a few minutes in-region, up to ~1 h for a geo-restore;
  RTO ~1 h in-region, a few hours for a geo-restore (runbook). Blob: soft delete 30 days for blobs and containers,
  **versioning** with a lifecycle rule that removes previous versions after 30 days (`versionRetentionDays` in
  `modules/storage.bicep`). Storage is **GZRS** (`storageSkuName`): three zones of UAE North plus an asynchronous copy
  in UAE Central (Azure's lag is typically under 15 min); after a regional loss the account can be failed over
  (runbook "Geo-restore"). The Container Apps environment is **zone redundant** (`zoneRedundant` in
  `modules/environment.bicep`, no extra charge, needs the VNet subnet, /27 or larger, ours is /23): replicas are
  placed across zones and a zone loss reschedules them. Both settings must be right from run 1: the environment's zone
  redundancy cannot be changed later. PostgreSQL stays in one zone (no HA). UAE Central is an access-restricted
  region: a geo-restore or failover there needs IT to request access for the subscription first.

- **Monitoring** (`param monitoring`, on by default; [docs/ops/monitoring.md](../../docs/ops/monitoring.md)). Azure
  Monitor e-mails the alerts to `monitoring.alertEmails` itself; the app sends no e-mail (D62). Metric alerts: web / api
  5xx, replica restarts, CPU and memory of the three apps; PostgreSQL alive, CPU, storage, connections, failed
  connections, CPU credits (Burstable); Blob availability. Log alerts (Log Analytics, every 5 min over 15 min): api 5xx
  share, readiness / probe failures, failed sign-ins + 429, `permission denied` / RLS refusals, error lines. Diagnostic
  settings send PostgreSQL logs + metrics and Blob write / delete logs + metrics to `<prefix>-logs`. Thresholds are
  parameters of `modules/monitoring.bicep` / `modules/log-alerts.bicep`. No Application Insights SDK in the app: the
  api's JSON request log (request id, status, duration, user id) is the request telemetry; the optional availability
  test needs no SDK either. Needs the `Microsoft.Insights` resource provider.

## One-time setup (before the first deployment)
Run in Azure Cloud Shell (bash) or anywhere with `az` >= 2.60 and Bicep. Replace `<...>`.

```bash
SUB=<subscription-id>; RG=<resource-group>; LOC=uaenorth; REPO=<org>/<repo>
az account set -s "$SUB"
for p in Microsoft.App Microsoft.OperationalInsights Microsoft.DBforPostgreSQL Microsoft.Storage Microsoft.Network \
         Microsoft.ManagedIdentity Microsoft.KeyVault Microsoft.Security Microsoft.Insights; do az provider register -n "$p"; done
az group create -n "$RG" -l "$LOC"        # or use the group IT created

# GitHub Actions -> Azure with OpenID Connect (no secret stored in GitHub)
az identity create -g "$RG" -n github-deploy
CLIENT_ID=$(az identity show -g "$RG" -n github-deploy --query clientId -o tsv)
PRINCIPAL_ID=$(az identity show -g "$RG" -n github-deploy --query principalId -o tsv)
az identity federated-credential create -g "$RG" --identity-name github-deploy -n github-production \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "repo:${REPO}:environment:production"
az role assignment create --assignee-object-id "$PRINCIPAL_ID" --assignee-principal-type ServicePrincipal \
  --role Contributor --scope "$(az group show -n "$RG" --query id -o tsv)"
echo "AZURE_CLIENT_ID=$CLIENT_ID AZURE_TENANT_ID=$(az account show --query tenantId -o tsv) AZURE_SUBSCRIPTION_ID=$SUB"
```

GitHub (repository settings):
1. **Environments -> New environment `production`**: required reviewers = the release approvers; deployment branches and
   tags = `main` and tags `v*`. Variables: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`,
   `AZURE_RESOURCE_GROUP`, `PUBLIC_URL` (e.g. `https://submittals.innovogroup.com`), optional `HEALTH_URL`,
   `AZURE_NAME_PREFIX`, `SMOKE_USER_EMAIL`, `SMOKE_PROJECT_CODE`; optional secret `SMOKE_USER_PASSWORD` (turns on the
   post-deploy production smoke, e2e/smoke). The smoke account is a **Viewer of one real project**, never an admin
   (security review I2), created after the first real import (uat-checklist H5).
2. **Branch protection on `main`**: require a PR, require the CI checks (`Lint, typecheck, unit, architecture`,
   `Dependency audit (production, high and critical)`, `API integration (PostgreSQL via Testcontainers)`, `Real app in the browser (contract + e2e)`, `Docker images build + smoke test`, `Bicep, shell and workflow lint`).
3. **Tag protection** (rulesets): only maintainers may create `v*` tags. Enable Dependabot alerts and updates.
4. **Registry pull token for Azure**: a classic personal access token of a service account with only `read:packages`
   (GHCR does not accept fine-grained tokens), kept in the company password vault, passed as `GHCR_READ_TOKEN` and
   stored by the template as the Container Apps secret `registry-password`. Expiry in the calendar (runbook).

## Deploy the infrastructure
The images of `imageTag` must exist (push a `v*` tag first). Secrets come from the shell, never from a file. Keep every
generated value in the company password vault; all of them must be passed again on every run.

```bash
cp infra/azure/main.example.bicepparam infra/azure/main.bicepparam   # edit: org, tag, SharePoint, ...
export GHCR_READ_TOKEN=<token>                                       # read:packages only
for v in POSTGRES_ADMIN_PASSWORD DB_MIGRATOR_PASSWORD DB_API_PASSWORD DB_WORKER_PASSWORD; do
  export "$v=$(openssl rand -hex 32)"; done                          # first run only; afterwards from the vault
export SESSION_SECRET="$(openssl rand -base64 48)"
export SHAREPOINT_CLIENT_SECRET=<app secret or empty>
az deployment group create -g "$RG" -n "submittals-$(date +%Y%m%d%H%M)" \
  -f infra/azure/main.bicep -p infra/azure/main.bicepparam
az containerapp job start -g "$RG" -n submittals-db-roles             # go-live: creates the 4 database roles
```

Re-running the template is safe (idempotent) **with the currently deployed `imageTag`** (otherwise it changes the images,
bypassing the migration step).

### Custom domain + free managed certificate (three runs)
1. Run with `customDomainName = ''`. Note the outputs `webDefaultFqdn` and `customDomainVerificationId`.
2. IT creates DNS records: `CNAME submittals.<domain> -> <webDefaultFqdn>` and `TXT asuid.submittals.<domain> ->
   <customDomainVerificationId>`. Then run with `customDomainName = 'submittals.<domain>'`, `bindCustomDomain = false`
   (adds the host name and issues the certificate, a few minutes).
3. Run with `bindCustomDomain = true` (binds the certificate; keep `true` from now on). Renewal is automatic.

## Environment variables -> Azure settings
API and worker read the same variables (validated at start-up by `apps/api/src/platform/config`; production refuses
placeholders and weak values; exit code 78 with the variable names). "Secret" = Container Apps (or Key Vault) secret.

| Variable | Azure value | Kind | From (main.bicep) |
|---|---|---|---|
| `NODE_ENV` | `production` | plain | fixed (apps.bicep) |
| `PORT` | `4000` | plain | fixed; ingress targetPort 4000 |
| `LOG_LEVEL` | `info` | plain | `logLevel` |
| `ALLOWED_ORIGINS` | `https://<custom domain>,https://<web default fqdn>` | plain | computed (required in production) |
| `API_DOCS_ENABLED` | `false` | plain | fixed |
| `TRUST_PROXY` | `10.40.0.0/23,loopback` (the apps subnet) | plain | `trustProxy` (empty = from `appsSubnetPrefix`) |
| `SHUTDOWN_GRACE_SECONDS` | default `25` (Container Apps allows 30; compose `stop_grace_period: 30s`) | plain | not set |
| `BUSINESS_TIME_ZONE` | `Asia/Dubai` | plain | `businessTimeZone` |
| `FIXED_TODAY` | never set (refused in production) | - | - |
| `DATABASE_URL` (api) | `postgresql://innovo_api:<pw>@<server>.postgres.database.azure.com:5432/innovo_submittals?sslmode=require` | **secret** `api-database-url` | `dbApiPassword` (env `DB_API_PASSWORD`) |
| `DATABASE_URL` (worker) | same with `innovo_worker` | **secret** `worker-database-url` | `dbWorkerPassword` (env `DB_WORKER_PASSWORD`) |
| `DATABASE_URL` (migrate job) | same with `innovo_migrator` | **secret** `migration-database-url` | `dbMigratorPassword` (env `DB_MIGRATOR_PASSWORD`) |
| `ADMIN_DATABASE_URL`, `DB_*_PASSWORD` (db-roles job) | admin URL + the 3 role passwords | **secrets** | `postgresAdminPassword` + the three above |
| `JOBS_SCHEMA` | default `pgboss` | plain | not set |
| `JOBS_MIGRATE` | `true` \| `false` \| `1` \| `0`; default `false` in production (`true` elsewhere): the api / worker run no pg-boss DDL, the migrate job's `pg-boss migrate` as innovo_migrator owns it. Never set it on Azure or compose (the runtime roles may not run DDL; ADR-0019) | plain | not set |
| `SESSION_SECRET` | 48 random bytes, base64 | **secret** `session-secret` | `sessionSecret` (env `SESSION_SECRET`) |
| `SESSION_IDLE_MINUTES` | `120` | plain | `sessionIdleMinutes` |
| `SESSION_COOKIE_SECURE` | `true` | plain | fixed |
| `ALLOWED_EMAIL_DOMAIN` | `innovogroup.com` | plain | `allowedEmailDomain` |
| `ALLOW_LOG_EDITS` | `true` | plain | `allowLogEdits` |
| `LOGIN_RATE_LIMIT_PER_IP` | default `100` per 15 min per replica (one office behind one public IP shares it; ADR-0014 A2) | plain | not set |
| `STORAGE_DRIVER` | `azure-blob` | plain | fixed |
| `STORAGE_LOCAL_PATH` | unused on Azure | - | - |
| `AZURE_STORAGE_CONNECTION_STRING` | account connection string (key 1, or key 2 during rotation) | **secret** `storage-connection-string` | computed (`listKeys`, `storageKeyIndex`) |
| `AZURE_STORAGE_CONTAINER` | `submittals` | plain | storage module |
| `UPLOAD_MAX_MB` | `50` | plain | `uploadMaxMb` |
| `DATABASE_POOL_MAX`, `DATABASE_POOL_WAIT_MS`, `JOBS_POOL_MAX` (D68) | api: `20` connections per process, `5000` ms wait for a free one (then 503 `SERVICE_BUSY`), `3` for pg-boss; worker: `10` and `8` (wait: API default) | plain | `capacity.api.poolMax`, `.poolWaitMs`, `.jobsPoolMax`; `capacity.worker.poolMax`, `.jobsPoolMax` |
| `PORTFOLIO_MAX_CONCURRENT`, `PORTFOLIO_MAX_QUEUED` (D68, **api only**) | `2` heavy portfolio requests at once per replica, `4` waiting, then 503 `SERVICE_BUSY` | plain | `capacity.api.portfolioMaxConcurrent`, `.portfolioMaxQueued` |
| `PORTFOLIO_QUEUE_WAIT_MS`, `PORTFOLIO_EXPORT_MAX_CONCURRENT` (D68, **api only**) | `5000` ms a queued portfolio request (or export) waits for a slot, then 503 `SERVICE_BUSY` + `Retry-After`; `1` concurrent Excel export per replica (the two project exports, ADR-0031: one project by whole months; 2 more wait up to `PORTFOLIO_QUEUE_WAIT_MS`, then 503 `SERVICE_BUSY`; an export does not count against `PORTFOLIO_MAX_CONCURRENT`) | plain | `capacity.api.portfolioQueueWaitMs`, `.portfolioExportMaxConcurrent` |
| `SHAREPOINT_ENABLED` | `false` until IT delivers the app registration, then `true` | plain | `sharepointEnabled` |
| `SHAREPOINT_AUTH` | `app` | plain | fixed |
| `SHAREPOINT_TENANT_ID`, `SHAREPOINT_CLIENT_ID`, `SHAREPOINT_SITE_URL` (https), `SHAREPOINT_SD_FOLDER`, `SHAREPOINT_MS_FOLDER`, `SHAREPOINT_AB_FOLDER` (required in app mode), `SHAREPOINT_POLL_MINUTES` | from IT | plain | `sharepoint*` |
| `SHAREPOINT_CLIENT_SECRET` | app registration secret | **secret** `sharepoint-client-secret` | `sharepointClientSecret` (env `SHAREPOINT_CLIENT_SECRET`) |
| `SHAREPOINT_TOKEN_KEY` | not used (`delegated` mode is for development only) | - | - |
| `SYNC_HOLD_MANY_REMOVED_PERCENT`, `SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT` | defaults `20`, `25` | plain | not set; add to `settings` in main.bicep to change |
| `SEED_DATABASE_URL` | interactive `admin-create` / `admin-reset` / `clean-start` only; otherwise asked (hidden) | shell | typed in the exec session |
| `REFERENCE_DATA_DIR` | `/app/reference` | image | Dockerfile |

Web app (`<prefix>-web`), **no secrets**:
- run time: `API_PROXY_TARGET=http://<prefix>-api`, `WEB_ENFORCE_HTTPS=true` (HSTS + CSP upgrade-insecure-requests);
  the image sets `PORT=3000`, `HOSTNAME=0.0.0.0`. Probes: `/healthz` (no API call).
- build time (release.yml / Dockerfile): `NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=innovogroup.com`. No public source maps.

Registry: secret `registry-password` on every app and job (`registryPassword`, env `GHCR_READ_TOKEN`).

## Sizing and cost levers
Load (D66): **at most 50 concurrent users**. With think time that is roughly 5-15 requests in flight at peak, well
under one replica's scale threshold (api 50, web 100 concurrent requests).
- api 1 vCPU / 2 GiB, **1-2 replicas** (photo re-encoding needs up to ~200 MB per decode, serialised, ADR-0016).
- web 0.5 vCPU / 1 GiB, **1-2 replicas**. The second replica of each is headroom for bursts (a big Excel export, many
  dashboards at 9:00); a rollout starts the new revision next to the old one, so it does not need it.
- worker 1 vCPU / 2 GiB, 1 replica (safe with more, ADR-0014 A4; a second one needs `innovo_worker`'s connection limit
  raised from 40, see below): SharePoint / upload imports run here (SheetJS reads the whole workbook in
  memory; files up to 15 MB, up to 200 MB unpacked). Stay at 2 GiB until the workbook's memory chart shows the peak of
  the largest real import; move to 0.5 vCPU / 1 GiB only if that peak stays below ~60 % of 1 GiB (saves ~USD 35-40 / month).
- jobs per run only. PostgreSQL B2s (2 vCores, 4 GiB, max_connections a few hundred) with 32 GiB auto-grow storage
  (`modules/postgres.bicep`: the disk grows before it is full and never shrinks; the `pg-storage` alert fires above
  `pgStoragePercent`, 85 %). The largest grower is `month_snapshot_rows`, an estimated 3–10 GB a year at 100 projects ×
  5,000 rows; its limit and the plan beyond it are in ADR-0010 A7.
  B1ms (2 GiB) is not recommended: too little memory for the RLS queries, the KPI views and the connection pools.
- Database connections (D68), per process = `DATABASE_POOL_MAX` (Prisma) + `JOBS_POOL_MAX` (pg-boss) + 1 (pg-boss
  listener): **api** 20 + 3 + 1 = 24 x 2 replicas x 2 while a rollout overlaps the old and new revision = **96**,
  within `innovo_api`'s `CONNECTION LIMIT 120`; **worker** 10 + 8 + 1 = 19 x 2 overlapping revisions = **38**, within
  `innovo_worker`'s 40 (`docs/ops/db-roles.sql`; with only the code defaults, 20 + 8 + 1, the worker would exceed it,
  so Bicep and compose set `DATABASE_POOL_MAX` 10 and `JOBS_POOL_MAX` 8 explicitly; ranges: pool 1-200, jobs pool 1-50). Before raising `apiMaxReplicas` or a pool, check
  `replicas x 2 x (pool + jobs pool + 1) <= limit` (or raise the role limit with the database engineer). Heavy portfolio
  routes are capped per api replica (`PORTFOLIO_MAX_CONCURRENT` 2 running; `PORTFOLIO_MAX_QUEUED` 4 waiting up to `PORTFOLIO_QUEUE_WAIT_MS` 5 s, then 503
  `SERVICE_BUSY` with `Retry-After: 5`; a pool wait over `DATABASE_POOL_WAIT_MS` answers the same; health probes are
  never limited), so heavy portfolio reads cannot starve the pool. There is no portfolio export (ADR-0031): an export is
  one project by whole months, and one Excel export is prepared at a time per replica (`PORTFOLIO_EXPORT_MAX_CONCURRENT`).
Raise `apiMaxReplicas` / `webMaxReplicas` (`modules/apps.bicep`) or the SKU parameters if the CPU / memory / CPU-credit
alerts fire, or if the concurrent-user limit of D66 changes.
