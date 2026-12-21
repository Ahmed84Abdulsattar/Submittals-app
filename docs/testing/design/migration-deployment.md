# Migration and deployment plan

Review scope (test plan): "Migration & Deployment — plan and review application migration, deployment strategies, release
management, environment readiness, rollback procedures, and production deployment best practices".
Owner: architect, 25 Nov 2026. Operational detail: `docs/ops/go-live-checklist.md`, `docs/ops/runbook.md`,
`docs/ops/it-handoff.md`, `infra/azure/README.md`; decisions ADR-0018, ADR-0019, ADR-0011, D58.

## 1. What is migrated
There is no existing system to migrate from: today the logs are Excel files on SharePoint. "Migration" means bringing each
project's logs in:
| Source | Path | Decision |
|---|---|---|
| Unified SD / MS / AB logs (one each per project) | SharePoint sync (Graph, `SHAREPOINT_AUTH=app`) or manual upload | ADR-0007, ADR-0008, ADR-0015 |
| Old-format project logs (before a project switches to the unified files) | **Transitional legacy importer**, admin upload only, per-project legacy mapping profile | ADR-0011 |
| Past month-end figures | not back-filled; months are closed from go-live onwards | ADR-0011, ADR-0010 |
| Issues, lessons | entered in the app (no Excel import) | Q10, ADR-0017 |
| Users | created by the admin (no directory import) | ADR-0013 |

### 1.1 Legacy-importer transition (ADR-0011)
1. Admin imports each old log on the Import page (`legacy:import`, `POST /imports/analyse` + `POST /imports/{uploadId}/commit`),
   choosing project and log type; a layout nobody registered is mapped once (`mapping`) and recognised from then on; SD drawing rows are combined per Ref. + Rev. (Q11), all revisions kept (Q6), MEP rows skipped, Overdue
   calculated and flagged (`overdueSource = CALCULATED`).
2. When the project's unified file for that log type first syncs, the run is **held** (`LEGACY_SWITCH`) and shows how many
   legacy rows will be retired; nothing changes until an admin confirms (`legacy:switch`).
3. On confirm, legacy rows get `retiredAt` (read-only history, out of KPIs and the default register); further legacy
   uploads for that project + log type are refused (409 `LEGACY_UPLOAD_REFUSED`).
4. When every project uses unified files, the legacy profiles, endpoint and screen are deleted (a later release;
   `packages/importer` legacy folder is self-contained for that reason).
Tests: `apps/api/test/importing/legacy-switch.int.test.ts`, `legacy-generic.int.test.ts`, `legacy-i121.int.test.ts`,
`e2e/legacy-combined.spec.ts`.

## 2. Environments and readiness
| Environment | Purpose | State |
|---|---|---|
| Developer laptop | live web + API + PostgreSQL with RLS (embedded PostgreSQL) | in use; local test measurements labelled "laptop" (D63) |
| CI (GitHub Actions) | throw-away PostgreSQL 16 per test file (Testcontainers), demo build e2e, image smoke | workflows ready; runs once the repository is on GitHub |
| Production (Azure, UAE North) | the only hosted environment; UAT runs on it, then "clean start" | Bicep + scripts ready; waits for IT's subscription (go-live step 1) |
| Fallback (one Linux VM) | `docker-compose.prod.yml` + Caddy | ready, same images (ADR-0002) |

Readiness prerequisites (from IT, `docs/ops/it-handoff.md`): Azure subscription + resource group with Contributor (Owner /
User Access Administrator only for Key Vault mode), resource providers, DNS records for the custom domain, and — for
SharePoint — an Entra app registration with `Sites.Selected` read on the site. No SMTP (D62).

## 3. Go-live sequence (summary of `docs/ops/go-live-checklist.md`)
0. `main` green, tag `v1.2.1`, Release workflow green, security review closed.
1–5. Azure access, providers, GitHub OIDC identity, GitHub environment + branch protection, secrets in the company vault.
6. Infrastructure run 1 (`az deployment group create … main.bicep`, `imageTag=v1.2.1`). 6b. `db-roles` job (four logins).
7. **Deploy to Azure** workflow (approved): migrate job → api → worker → web → `/api/ready`.
8. Smoke on the default host; 8b client-IP spoofing check.
9–10. DNS, custom domain with a managed certificate (runs 2 and 3).
11. First admin via `az containerapp exec` (password shown once). 11b. Remove the admin login (`deployDbRolesJob=false`,
    delete job). 11c. Background job works with the runtime logins.
13 / 13b. SharePoint check and first sync of a pilot project, or manual upload.
13c. *Optional* (D69: not planned) — **Performance on Azure** (D66, D67): scenarios, load at the 50-user model, stress ramp (api 1 → 2 replicas), 8 h soak, from a temporary VM
    in UAE North; results in `docs/testing/performance/`. 14c. *Optional* re-check after the clean start.
14. UAT (`docs/ops/uat-checklist.md`), sign-off. 14b. **Clean start** (UAT data deleted, new admin).
15. Backup verified by a test point-in-time restore. 16. Monitoring and security checks. 17. Users invited. 18. Hand-over.

## 4. Deployment strategy
- **Immutable images** per release tag, same images for Azure and the VM fallback; configuration only through validated
  env vars and secrets.
- **Ordered rollout** (`infra/azure/deploy.sh`): migrations first (job, as `innovo_migrator`; a failure stops before any
  app changes), then api, worker, web — each a new Container Apps revision (single-revision mode), readiness-gated; finally
  `/api/ready` through the public address.
- **Zero-downtime intent**: api readiness `/api/ready` and graceful drain (503 while draining on SIGTERM); with
  `minReplicas: 1` a short overlap of old and new revision serves requests during the switch (connection limits sized for
  the overlap, `docs/ops/db-roles.sql`).
- **Release management**: SemVer tags on `main`, GitHub release with SBOM / provenance, deployment bundle and offline
  `docker save` images; deploy is a separate approved run (`scm.md` §4).

## 5. Rollback
| Situation | Procedure | Evidence |
|---|---|---|
| Failure during rollout (revision not ready, health check fails) | automatic: previous images put back | `infra/azure/deploy.sh` `rollback()` |
| Problem found after a release | run **Deploy to Azure** with the previous tag | runbook "Rollback to the previous tag" |
| Migration damaged data | point-in-time restore to a **new** server, re-point the apps (`postgresServerName`), deploy previous tag (RTO ≈ 1 h, RPO ≈ minutes, D64) | runbook "Restore the database" |
| Region outage (UAE North) | geo-restore from the geo-redundant backup to a new server in UAE Central, redeploy the Bicep there, fail the GZRS storage account over (files), re-point DNS (RTO a few hours; no HA standby by decision, D64; needs UAE Central access, it-handoff item 11) | runbook "Restore the database"; rehearsal on Azure (risk R4) |
| SharePoint sync misbehaves | `sharepointEnabled=false`; manual upload keeps working; held runs protect data (ADR-0008 A1) | runbook "Switch on SharePoint sync" |
| Corrections feature must stop | `ALLOW_LOG_EDITS=false` (kill switch, 403 `LOG_EDITS_DISABLED`) | ADR-0012 |
Rule that makes image rollback safe: **migrations are forward-only and backward compatible with the previous release**
(expand / contract, ADR-0018 §5).

## 6. Production deployment best practices applied
No secrets in git, GitHub or images (OIDC deploy, `@secure()` params, Container Apps secrets / Key Vault); least-privilege
DB logins and removal of the admin login after go-live; images non-root, pinned base digests, Trivy gate; approval before
production; health / readiness probes; automatic rollback; first admin created interactively (no password in logs);
backups 30 days PITR, **geo-redundant backup ON** (set at server creation, D64) + Blob **GZRS** (zone + geo-replicated), soft delete and versioning, zone-redundant Container Apps environment (26 Nov);
recovery targets RPO ≈ minutes, RTO ≈ 1 h in-region / a few hours for a geo-restore (D64); runbook for rotation of every secret.

## 7. Findings
| # | Severity | Finding | Action |
|---|---|---|---|
| M1 | Medium | No staging environment: UAT runs on production followed by a clean start (runbook). Releases after go-live are tested only in CI (browser checks on the real app) and on the laptop. | Accept for v1 (cost); add a second resource group (same Bicep, smaller SKUs) before the first release that contains a data migration with contract steps. Risk R5. |
| M2 | Low | CI runs the browser checks on the real web + API + PostgreSQL (ADR-0028); the deployed instance itself is checked only by the optional production smoke (`deploy-azure.yml`, needs `SMOKE_USER_PASSWORD`). | Set up the smoke user after the clean start (go-live 14b) so every deploy runs it. |
| M3 | Info | Rollback does not revert migrations by design. | Keep expand / contract in every PR review touching `apps/api/prisma`. |
