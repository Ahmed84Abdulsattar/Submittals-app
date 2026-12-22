# Deployment

Production runs on **Azure** (ADR-0018): Container Apps for web, api and worker, PostgreSQL Flexible Server with private
access, Blob storage, images from GitHub Container Registry. The same images run on a single Linux VM with Docker
Compose and Caddy as a fallback (ADR-0002). Everything is code: Bicep in [`infra/azure/`](../../infra/azure/README.md),
workflows in `.github/workflows/`.

Operations: [runbook](../ops/runbook.md) · [go-live checklist](../ops/go-live-checklist.md) ·
[monitoring](../ops/monitoring.md) · [IT hand-off](../ops/it-handoff.md) · [UAT checklist](../ops/uat-checklist.md).

## 1. Azure infrastructure
Defaults shown; every value is a Bicep parameter (`infra/azure/main.example.bicepparam`).

```mermaid
flowchart TB
  subgraph RG["Resource group (UAE North)"]
    subgraph CAE["Container Apps environment prefix-env<br/>workload profile Consumption, zone redundant"]
      WEB["prefix-web<br/>0.5 vCPU, 1 GiB, 1–2 replicas<br/>scale at 100 concurrent requests<br/>probe /healthz"]
      API["prefix-api<br/>1 vCPU, 2 GiB, 1–2 replicas<br/>scale at 50 concurrent requests<br/>probes /api/health, /api/ready"]
      WRK["prefix-worker<br/>same image, 1 vCPU, 2 GiB<br/>1 replica (safe with more, ADR-0014 A4), no ingress"]
      JM["job prefix-migrate<br/>every rollout"]
      JR["job prefix-db-roles<br/>go-live and password rotation only"]
    end
    PG[("PostgreSQL Flexible Server 16<br/>Burstable B2s, 32 GiB auto-grow<br/>PITR 30 days, geo-redundant backup<br/>no HA standby, TLS required")]
    SA[("Storage account StorageV2, GZRS<br/>private container submittals<br/>soft delete 30 days + versioning")]
    LA["Log Analytics prefix-logs<br/>30-day retention"]
    MON["Azure Monitor<br/>metric + log alerts, workbook"]
    KV["optional Key Vault (RBAC)<br/>+ user-assigned identity"]
  end
  subgraph PAIR["Paired region UAE Central"]
    GEO[("PostgreSQL geo-redundant backups")]
    GEOSA[("Blob secondary copy (GZRS)")]
  end
  GHCR[("ghcr.io<br/>innovo-submittals-api / -web")]
  GRAPH["graph.microsoft.com<br/>login.microsoftonline.com"]
  CAE --> LA --> MON
  API --> PG
  WRK --> PG
  JM --> PG
  JR --> PG
  API --> SA
  WRK --> SA
  API -. secrets .-> KV
  WRK -. secrets .-> KV
  CAE -->|image pull, read:packages token| GHCR
  WRK -->|"SHAREPOINT_AUTH=app"| GRAPH
  PG -. geo-redundant backup .-> GEO
  SA -. geo-replication .-> GEOSA
```
| Component | Choice | Why |
|---|---|---|
| Compute | Container Apps (Consumption), zone-redundant environment | managed scaling and revisions, no VMs to patch |
| api ↔ web | the web's `/api/*` route handler forwards to `http://<prefix>-api` (internal ingress) | one origin for the SameSite=Strict cookies; the api is never public |
| Database | PostgreSQL 16 Flexible Server, Burstable B2s, private access | managed backups and PITR; the `pg-cpu-credits` alert signals when to move to General Purpose |
| Files | Blob storage GZRS, container `submittals` | attachments, project photos and uploaded logs, zone- and geo-replicated |
| Secrets | Container Apps secrets from `@secure()` parameters; Key Vault optional | short IT list; Key Vault is one parameter away |
| Registry | GitHub Container Registry | built by the release workflow; Azure pulls with a `read:packages` token |
| Sizing | at most 50 concurrent users (requirement D66), about 12 requests/s nominal and 24 at peak | one replica of each app carries it; the second replica of web and api is burst headroom. The worker runs one replica: the code is safe with more (pg-boss policies and the per-log lock, ADR-0014 A4), but a second one needs memory and a higher `innovo_worker` connection limit first |
| Database growth | the frozen month-end rows (`month_snapshot_rows`) grow by an estimated 3–10 GB a year at 100 projects × 5,000 rows | storage auto-grow and the `pg-storage` alert; the table's limit and the plan beyond it are in ADR-0010 A7 |

## 2. Network
```mermaid
flowchart LR
  USR["Users (browser)"]
  DNS["Public DNS (IT)<br/>CNAME submittals.domain<br/>TXT asuid.submittals.domain"]
  subgraph VNET["VNet 10.40.0.0/16"]
    subgraph SNA["Subnet apps 10.40.0.0/23<br/>delegated to Container Apps<br/>service endpoint Microsoft.Storage"]
      ING["Environment ingress<br/>TLS 1.2+, HTTP → HTTPS<br/>managed certificate<br/>optional IP allow-list"]
      WEB["web :3000<br/>external ingress"]
      API["api :4000<br/>internal ingress only"]
      WRK["worker<br/>no ingress"]
    end
    subgraph SNP["Subnet postgres 10.40.2.0/28<br/>delegated to PostgreSQL"]
      PG[("PostgreSQL :5432<br/>public access disabled<br/>TLS required")]
    end
  end
  PDNS["Private DNS zone<br/>prefix-pg.private.postgres.database.azure.com"]
  SA[("Storage account<br/>default action Deny<br/>allow: apps subnet only")]
  EXT["Outbound HTTPS:<br/>graph.microsoft.com, login.microsoftonline.com<br/>(when SharePoint sync is on), ghcr.io"]
  USR -->|"HTTPS 443"| ING
  USR -.-> DNS
  ING --> WEB
  WEB -->|"/api/* inside the environment"| API
  API -->|TLS| PG
  WRK -->|TLS| PG
  API -->|"HTTPS, service endpoint"| SA
  WRK -->|HTTPS| SA
  PG -.-> PDNS
  WRK --> EXT
  API -.->|"admin: SharePoint status, poll now"| EXT
```
- Only the web app is public. `TRUST_PROXY` = the apps subnet plus loopback, so the real client address is taken from
  `X-Forwarded-For` whatever the number of internal hops, and forged prefixes are never reached (checked at go-live).
- Keep the VNet range outside the company and VPN ranges. Optional hardening: an NSG on the apps subnet (inbound 443
  only) and a WAF in front of the ingress if IT requires one.
- No inbound connection from SharePoint: the worker polls Graph. With `SHAREPOINT_ENABLED=false` there is no outbound
  dependency besides the image registry.

## 3. CI/CD pipeline
```mermaid
flowchart TB
  DEV["Work branch"] -->|pull request| CI
  subgraph GH["GitHub (private company repository)"]
    CI["ci.yml — every PR and push to main<br/>1. Lint, typecheck, unit, architecture, pnpm audit<br/>2. API integration (PostgreSQL via Testcontainers)<br/>3. Real app in the browser: contract suite + e2e<br/>4. Docker images build + smoke test + Trivy<br/>5. Bicep, shell and workflow lint"]
    MAIN["main (protected:<br/>1 approval, CODEOWNERS, all checks green)"]
    TAG["tag vX.Y.Z on a main commit"]
    REL["release.yml<br/>guard: tag is on main → CI again →<br/>build + push images with SBOM and provenance →<br/>smoke test of the pushed images →<br/>GitHub release: deploy bundle, offline images, SHA256SUMS"]
    GHCR[("GHCR<br/>:vX.Y.Z and :sha-short")]
    DEP["deploy-azure.yml (manual, input = tag)<br/>environment production: required reviewer<br/>Azure login by OIDC, no secret"]
    CI --> MAIN --> TAG --> REL --> GHCR
    TAG -.-> DEP
  end
  subgraph AZ["Azure — infra/azure/deploy.sh"]
    MIG["1. job migrate<br/>prisma migrate deploy, pg-boss migrate<br/>as innovo_migrator"]
    API["2. api — new revision, wait until ready"]
    WRK["3. worker — new revision"]
    WEB["4. web — new revision"]
    HC{"5. GET /api/ready<br/>through the public address"}
    OK["done; optional read-only smoke"]
    RB["rollback: previous images<br/>(migrations stay: expand / contract)"]
    MIG --> API --> WRK --> WEB --> HC
    HC -->|200| OK
    HC -->|fail| RB
    API -.->|fail| RB
    WEB -.->|fail| RB
  end
  DEP --> MIG
  GHCR -->|pull| AZ
  subgraph VM["Fallback: one Linux VM"]
    CMP["docker-compose.prod.yml<br/>postgres, db-roles, migrate,<br/>api, worker, web, Caddy (HTTPS)"]
  end
  REL -->|"deploy bundle or docker load"| CMP
```
- Actions are pinned by commit SHA; the default `GITHUB_TOKEN` is read-only and workflows request `packages: write` /
  `id-token: write` only where needed; concurrency groups prevent two deploys at once.
- Dependabot proposes weekly updates for npm (minor and patch grouped), Docker base-image digests, Compose and Actions.
- A migration failure stops the rollout before any app changes. Migrations are forward-only and backward compatible with
  the previous release (expand / contract), so a rollback only swaps images.
- SemVer: major = a breaking API or a data migration that needs coordinated steps, minor = features, patch = fixes.
  Deploying an older tag is the rollback.

## 4. Environments
| Environment | Purpose | Notes |
|---|---|---|
| Developer machine | web + API + worker + embedded PostgreSQL with RLS | `pnpm dev`; no Docker or admin rights needed |
| CI (GitHub Actions) | throw-away PostgreSQL 16 per integration test file, the whole app in the browser on an empty database, image smoke | every PR |
| Production (Azure, UAE North) | the hosted environment; UAT runs on it, followed by a clean start | runbook "Clean start after UAT" |
| Fallback (one Linux VM) | `docker-compose.prod.yml` + Caddy, same images | ADR-0002; runbook "On-prem fallback" |

A staging resource group (same Bicep, smaller SKUs) is recommended before the first release that contains a data
migration with contract steps.

## 5. Backup and disaster recovery
Recovery level of requirement D64: geo-redundant PostgreSQL backup, 30-day point-in-time restore, no HA standby; Blob
GZRS with soft delete and versioning; zone-redundant Container Apps environment.

| Scenario | Recovery | RPO | RTO |
|---|---|---|---|
| Bad release | deploy the previous tag (automatic on a failed health check) | 0 | ~10 min |
| Data damaged (mistake, bad migration) | point-in-time restore to a **new** server, re-point the apps | minutes | ~1 h |
| File deleted or overwritten | undelete, or restore the previous blob version | 0 | minutes |
| Zone failure | apps and storage continue in the other zones; PostgreSQL returns with the zone or is restored into another zone | minutes | ~1 h (database) |
| Region failure | geo-restore PostgreSQL and redeploy the stack in UAE Central; storage account failover | database ≤ ~1 h, files typically < 15 min | a few hours |

Excel remains the master record, so log rows changed after a restore point come back with the next sync; app-only data
(comments, corrections, issues, snapshots) after the restore point is the real RPO. The local logical backup and restore
drill and its results are in [docs/testing/database/report.md](../testing/database/report.md); the Azure restore commands are in the
runbook. UAE Central is an access-restricted region: access must be requested by IT before it is needed.

## 6. Monitoring
- api and worker write pino JSON lines to stdout → Log Analytics (`ContainerAppConsoleLogs_CL`); one line per request
  with `requestId`, method, path (without query string), status, duration and user id; errors carry the request id.
- The web error page shows the API's `x-request-id`; one KQL query returns every line of that request.
- Azure Monitor alerts (metric and log) go to an IT action group; the application itself sends no e-mail. A workbook
  shows requests, latency percentiles, errors, sign-in failures, replica events and PostgreSQL metrics.
- `audit_log` and `login_attempts` in PostgreSQL are the audit trail.

Details and queries: [docs/ops/monitoring.md](../ops/monitoring.md).

## 7. Monthly cost estimate
UAE North, pay-as-you-go list prices in USD, no enterprise discount; one production environment, at most 50 concurrent
users, web and api active about 30 % of the time, worker counted as always active, database under 5 GB, 100–500 GB of
files, 1–3 GB of logs per month. **Estimate only**: confirm with the Azure Pricing Calculator for the subscription's offer.

| Item | Basis | USD / month |
|---|---|---|
| Container Apps (Consumption) | api + worker 1 vCPU / 2 GiB, web 0.5 vCPU / 1 GiB at min 1 replica (a second replica is billed only while it runs); zone redundancy free | 130–230 |
| PostgreSQL Flexible B2s | compute + 32 GiB storage | 60–80 |
| PostgreSQL backups | PITR within the free allowance; the geo-redundant copy is billed | 3–10 |
| Blob storage GZRS Hot | 100–500 GB + versions / soft-deleted data + geo-replication + transactions | 8–30 |
| Log Analytics | 1–3 GB (within the free 5 GB), 30-day retention included | 0–5 |
| Azure Monitor alerts | metric and log alert rules | ~10 |
| DNS zone, VNet, certificate, outbound data | | 1–5 |
| Optional: availability test | 3 locations every 15 min | ~10 |
| Optional: Defender for Storage | per account + per GB scanned | 10 + 0.15 / GB |
| **Total (without optional items)** | | **~210–370** |

Optimisation options: move the worker to 0.5 vCPU / 1 GiB once the memory peak of the largest real import is known
(imports parse the whole workbook in memory); a lifecycle rule moving files older than 180 days to the Cool tier; a
1-year reservation after a move to General Purpose PostgreSQL; drop health-probe request lines from Log Analytics if
ingestion grows.
