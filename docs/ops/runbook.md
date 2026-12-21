# Runbook — Submittals platform in production (Azure, ADR-0018)

`RG` = resource group, `P` = name prefix (default `submittals`), apps `$P-web`, `$P-api`, `$P-worker`, jobs `$P-migrate`
and `$P-db-roles`. Database logins (ADR-0019): `innovo_api` (api), `innovo_worker` (worker), `innovo_migrator` (migrate
job, seed CLIs), server admin (db-roles job only).
Infrastructure details and the variable map: [infra/azure/README.md](../../infra/azure/README.md). Go-live order:
[go-live-checklist.md](go-live-checklist.md). On-prem fallback (one VM, Docker): last section.

## Health check
- **`https://<site>/api/ready`** -> `200`: web ingress -> web proxy -> API -> PostgreSQL all answer (503 problem+json
  otherwise, also while a replica drains on shutdown). `"degraded": ["storage"]` in the answer: the app works, but uploads
  and downloads of files do not. The deploy script waits for a 200 without it.
- `https://<site>/api/health` -> `200`: the API process alone (liveness, no dependencies).
- `https://<site>/healthz` -> `200`: the web app alone (no API call). Container Apps probe `/api/health` (api liveness),
  `/api/ready` (api readiness) and `/healthz` (web). Who may read the logs: restrict Log Analytics access, request logs contain user ids.
- Logs: `az containerapp logs show -g $RG -n $P-api --follow` (also `$P-worker`, `$P-web`); history in Log Analytics
  `<P>-logs`: `ContainerAppConsoleLogs_CL | where ContainerAppName_s == "submittals-api" | order by TimeGenerated desc`.
- **Monitoring**: alerts (e-mailed by Azure Monitor, action group `$P-alerts`), the workbook `$P operations`, KQL for a
  request id (the reference on the web error page), audit trail lookups and security events: [monitoring.md](monitoring.md).
- A container that exits with code **78** has an invalid configuration: its log lists the variable names (never values).
- **Client-IP spoofing check** (after the first deployment and after any proxy change): one failed login with a
  forged header, then the stored address must be YOUR public IP, not 203.0.113.7:
  `curl -s -o /dev/null -w '%{http_code}
' -X POST https://<site>/api/auth/login -H 'content-type: application/json' -H 'X-Forwarded-For: 203.0.113.7' -d '{"email":"nobody@innovogroup.com","password":"wrong-password"}'`
  then check the latest login attempt / audit entry (admin audit view, or Log Analytics request log `ip`). It must be
  your real public IP: 203.0.113.7 means a forged address is trusted, an internal 10.x address means the proxies are not
  all trusted. Either way fix `TRUST_PROXY` (default = apps subnet + loopback), re-run the infrastructure, repeat.

## First deployment
1. One-time Azure + GitHub setup and the infrastructure: README "One-time setup" and "Deploy the infrastructure".
2. **Database roles**: `az containerapp job start -g $RG -n $P-db-roles`, wait for `Succeeded`
   (`az containerapp job execution list -g $RG -n $P-db-roles -o table`). Until then api / worker restart in a loop
   (their logins do not exist yet); that is expected.
3. GitHub -> Actions -> **Deploy to Azure** -> tag `v1.2.1` -> approve. It runs the migrations, rolls out, checks health.
4. **Bootstrap the first administrator** (password printed once, to your terminal only, never to central logs):
   ```bash
   az containerapp exec -g $RG -n $P-api --command sh
   # inside the container (it asks for the innovo_migrator URL, input hidden:
   #   postgresql://innovo_migrator:<DB_MIGRATOR_PASSWORD>@<postgresFqdn>:5432/innovo_submittals?sslmode=require)
   submittals admin-create --email <name>@innovogroup.com --name "<Full Name>"
   exit
   ```
   Refuses (exit 3, nothing changed) when an administrator already exists. The reference lists were already loaded by
   the migrate job. Sign in, change the password, create the other
   users (ADR-0013). If the one-time password ever appeared in a log, reset it (break-glass below).
5. Set `deployDbRolesJob = false`, re-run the infrastructure (current tag) and delete the job, which is the only place
   holding the admin login: `az containerapp job delete -g $RG -n $P-db-roles --yes`.

## Upgrade (new release)
1. Merge to `main` (CI green), then tag: `git tag v1.3.0 && git push origin v1.3.0`.
2. **Release** workflow: CI again, images `ghcr.io/<org>/innovo-submittals-{api,web}:v1.3.0` (+ `sha-<short>`) with SBOM
   and provenance, smoke test, GitHub release with the deployment bundle.
3. **Deploy to Azure** workflow with `v1.3.0`, approved by a reviewer. Order: migrate job (stop on failure, nothing
   changed) -> api -> worker -> web -> health. Any failure after the migration puts the previous images back.
4. Check: `/api/health`, sign in, open a project dashboard.
5. After an upgrade that adds or changes the register index (ADR-0029, ADR-0030; first time with 1.2.1): the worker
   rebuilds every stale log at start-up and every 10 minutes. Until a log is rebuilt, an "All projects" page may answer
   "busy, try again" for a few seconds. To fill it at once: `az containerapp exec -g $RG -n $P-worker --command sh`, then
   `submittals register-index rebuild --all` (on-prem: `docker compose run --rm worker register-index rebuild --all`).

## Rollback to the previous tag
Run **Deploy to Azure** with the previous tag (e.g. `v1.2.0`). Migrations are forward-only and stay applied, so every
migration must be backward compatible with the previous release (**expand / contract**: add columns/tables first, remove
only in a later release). By hand: `bash infra/azure/deploy.sh -g $RG --tag v1.2.1 --image-prefix ghcr.io/<org>/innovo-submittals`.
If a migration itself damaged data: restore the database (next section) to just before the deployment, then deploy the
previous tag.

## Restore the database from the Azure backup (point in time, to a NEW server)
Recovery level (D64): automated backups with **point-in-time restore for 30 days**, plus a **geo-redundant copy** in the
paired region UAE Central (next section); no high-availability standby (Burstable B2s). Targets: **RPO** a few minutes
in-region (transaction logs are archived continuously), up to about 1 h for a geo-restore (Azure's geo-copy lag);
**RTO** about 1 h for an in-region restore (restore + infra re-run + checks), a few hours for a geo-restore.
Rehearse once before go-live and then yearly in a throw-away resource group; record the `time` of the restore command,
of the infrastructure re-run and of the restart until `/api/ready` answers. Local evidence (laptop, logical backup and
restore, 154 MB): 0 differences, 11/11 app checks, 37 s (docs/testing/database/report.md).
A restore never overwrites the running server.
```bash
OLD=<current server, output postgresServerName>
NEW=$P-pg-restored-$(date +%m%d)
az postgres flexible-server restore -g $RG -n $NEW --source-server $OLD --restore-time "2026-12-01T08:00:00Z" \
  --subnet $(az network vnet subnet show -g $RG --vnet-name $P-vnet -n postgres --query id -o tsv) \
  --private-dns-zone $P-pg.private.postgres.database.azure.com
```
(The delegated /28 subnet may hold several servers.) Before pointing the apps at it, compare the restored server with the old one (read-only), with the migrator login of
each server. The servers have private access only: use a temporary VM in a non-delegated subnet of `$P-vnet` (the two
existing subnets are delegated), e.g. `az network vnet subnet create -g $RG --vnet-name $P-vnet -n ops
--address-prefixes 10.40.3.0/27`, with a checkout of the release tag and `pnpm i`. Delete the VM and the subnet
before the infrastructure re-run below (the template declares the VNet's subnets and would fail on an extra one in use).
```bash
read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL      # postgresql://innovo_migrator:…@<OLD>.postgres.database.azure.com/innovo_submittals?sslmode=require
read -rs RESTORED_DATABASE_URL && export RESTORED_DATABASE_URL  # the same on <NEW>
node scripts/ops/backup-drill/verify.mjs --json verify.json
```
Every catalog part (policies, row-level security, grants, functions, triggers, indexes, constraints, views, default
privileges, extensions, migrations) must be identical ("Catalog identical, every table present."). Row counts may be
lower than on the live server (the restore is older), never a missing table. RPO actually reached = restore time minus
the newest `audit_log.created_at` in the restored server.

Then point the apps at it: set `postgresServerName = '<NEW>'` in
`main.bicepparam` and re-run the infrastructure deployment with the **current** image tag (it rewrites the three
database URLs), then restart the apps (below). Check `/api/health` and the latest data; delete the old server only after
the users confirmed. A restored server keeps the source's geo-redundancy setting; if it differs from
`postgresGeoRedundantBackup` (check `az postgres flexible-server show -g $RG -n $NEW --query backup.geoRedundantBackup`),
set the parameter to match before the re-run (the setting cannot be changed on an existing server).

## Restore a deleted or overwritten file (Blob soft delete + versioning, D64)
Deleted blobs and containers stay recoverable for 30 days (soft delete); every overwrite or delete also keeps the
previous **version**, removed by the lifecycle rule after 30 days (`versionRetentionDays`). The account accepts only the
Container Apps subnet: add your IP for the session (`az storage account network-rule add -g $RG -n <account> --ip-address <ip>`)
and remove it afterwards.
```bash
ACC=<storage account>; KEY=$(az storage account keys list -g $RG -n $ACC --query [0].value -o tsv)
az storage blob list --account-name $ACC --account-key "$KEY" -c submittals --prefix '<path>' --include dv -o table
az storage blob undelete --account-name $ACC --account-key "$KEY" -c submittals -n '<path>'            # soft-deleted
az storage blob copy start --account-name $ACC --account-key "$KEY" -c submittals -b '<path>' \
  --source-uri "https://$ACC.blob.core.windows.net/submittals/<path>?versionid=<version id>"           # older version
```

## Geo-restore after a regional outage (UAE North unavailable, D64)
Use only when UAE North is down for longer than the business accepts (Azure status page / Service Health), not for data
mistakes (use the point-in-time restore above). The geo-copy is restored as a **new server in UAE Central** to the latest
geo-replicated point (up to ~1 h behind). Prerequisites, prepared at go-live (checklist step 15): the subscription may
deploy to **UAE Central** (an access-restricted region: IT requests access from Microsoft) and Container Apps is offered
there (`az provider show -n Microsoft.App --query "resourceTypes[?resourceType=='managedEnvironments'].locations"`).
```bash
DR_RG=$RG-dr; SRC=/subscriptions/<sub>/resourceGroups/$RG/providers/Microsoft.DBforPostgreSQL/flexibleServers/<current server>
az group create -n $DR_RG -l uaecentral
# 1. Full stack in UAE Central (new empty server, apps, storage), same secrets and current image tag, monitoring on:
az deployment group create -g $DR_RG -f infra/azure/main.bicep -p infra/azure/main.bicepparam \
  -p imageTag=<current tag> postgresGeoRedundantBackup=false customDomainName= bindCustomDomain=false   # location = the RG's
# 2. Geo-restore into the DR VNet (the /28 subnet holds several servers) and its private DNS zone:
az postgres flexible-server geo-restore -g $DR_RG -n $P-pg-geo -l uaecentral --source-server "$SRC" \
  --subnet $(az network vnet subnet show -g $DR_RG --vnet-name $P-vnet -n postgres --query id -o tsv) \
  --private-dns-zone $P-pg.private.postgres.database.azure.com
# 3. Point the apps at it, then restart api, worker and web ("Rotate secrets" loop) and check:
az deployment group create -g $DR_RG -f infra/azure/main.bicep -p infra/azure/main.bicepparam \
  -p imageTag=<current tag> postgresServerName=$P-pg-geo postgresGeoRedundantBackup=false customDomainName= bindCustomDomain=false
curl -fsS https://<DR webDefaultFqdn>/api/ready
```
The database logins and their passwords come back with the server (no db-roles run). Then: IT points the CNAME / TXT of
the site at the DR web app (checklist steps 9-10, runs 2 and 3 in `$DR_RG`); set the GitHub variables
`AZURE_RESOURCE_GROUP`, `HEALTH_URL` and the OIDC identity's role to `$DR_RG`; delete the empty server of step 1.
**Files** (GZRS, D64): fail the storage account over to its UAE Central copy
(`az storage account show -g $RG -n <account> --query geoReplicationStats.lastSyncTime --expand geoReplicationStats`
shows what may be missing; then `az storage account failover -g $RG -n <account> --yes`, about an hour; the account
becomes LRS in UAE Central). Copy the files into the DR account server-side
(`azcopy copy "https://<account>.blob.core.windows.net/submittals?<SAS>" "https://<DR account>.blob.core.windows.net/submittals?<SAS>" --recursive`;
allow your IP on both accounts for the copy). Excel logs also re-sync from SharePoint. Afterwards re-enable GZRS on the
failed-over account if it is kept (`az storage account update --sku Standard_GZRS`).
When UAE North is back: either stay in UAE Central, or move back in a maintenance window (a point-in-time restore cannot
cross regions) with the logical backup path of docs/data/database.md section 8, tested by
`scripts/ops/backup-drill/drill.mjs`: stop api and worker; `DATABASE_URL=<DR db as innovo_migrator> node scripts/db/backup.mjs`;
on the server in `$RG` create a NEW empty database, run the db-roles job (docs/ops/db-roles.sql) on it,
`DATABASE_URL=<new db as innovo_migrator> node scripts/db/restore.mjs --file <dump> --yes`, run the db-roles job AGAIN
(it re-applies the job-queue grants and default privileges a dump does not carry), then the migrate job, then re-point
the apps as above (`postgresDatabaseName` / `postgresServerName`). Do not use `pg_restore --clean` into a database
prepared by db-roles.sql: it stops at `DROP EXTENSION pg_trgm` (owned by the admin). The two servers are in two VNets with private
access only: run the backup from a VM in a temporary subnet of the DR VNet and the restore from one in `$P-vnet` (as in
the point-in-time section), copying the dump between them, or peer the VNets for the window. Rehearse steps 1-3 once a year in a throw-away resource group (cost: a few hours of the stack).

## Rotate secrets
Re-run the infrastructure deployment with the new value(s) and the **current** image tag, then restart:
```bash
for app in $P-api $P-worker $P-web; do
  az containerapp revision restart -g $RG -n $app \
    --revision "$(az containerapp show -g $RG -n $app --query properties.latestRevisionName -o tsv)"
done
```
| Secret | How | Effect |
|---|---|---|
| `SESSION_SECRET` | new `openssl rand -base64 48` | everyone is signed out |
| PostgreSQL admin password | `az postgres flexible-server update -g $RG -n <server> --admin-password ...`, then the same value in `POSTGRES_ADMIN_PASSWORD` | none for the apps (they do not use it) |
| `DB_API_PASSWORD`, `DB_WORKER_PASSWORD`, `DB_MIGRATOR_PASSWORD` | new `openssl rand -hex 32`; re-run with `deployDbRolesJob = true`, start the `$P-db-roles` job (applies the new passwords), restart, then remove the job again | short errors between the job and the restart |
| Storage key (every 90 days) | 1. `az storage account keys renew -g $RG -n <account> --key key2`; 2. re-run with `storageKeyIndex = 1`, restart api + worker (now on key2); 3. `az storage account keys renew ... --key key1` (the old key is dead). Next time the other way round (`storageKeyIndex = 0`, renew key1 first) | none if done in this order |
| SharePoint client secret | new value from IT in `SHAREPOINT_CLIENT_SECRET` | - |
| GHCR pull token | new `read:packages` token in `GHCR_READ_TOKEN` | needed before the old one expires |
With Key Vault mode: update the secret in the vault instead, then restart.

## Switch on SharePoint sync (app mode, ADR-0008)
When IT sends tenant ID, client ID, client secret (Sites.Selected `read` granted on the site), site URL and the three folders:
set `sharepointEnabled = true` and the `sharepoint*` values in `main.bicepparam`, export `SHAREPOINT_CLIENT_SECRET`,
re-run the infrastructure deployment (current tag), restart api and worker. Check the connection first, read-only:
`az containerapp exec -g $RG -n $P-api --command sh`, then `submittals sharepoint-check` (token -> site -> library ->
SD / MS / As Built folders with file counts; exit 0 = all passed). Then in the app (admin): the sync status
page shows the SharePoint sources; "Poll now" imports the logs. If the API refuses to start (exit 78), a required SharePoint
variable is missing; its name is in the log. Rollback: `sharepointEnabled = false` (manual upload keeps working).

**SharePoint sync stopped** (alert `$P-sharepoint-poll-failures`, or Import "Needs your attention"): the worker log line
`Job integrations/sharepoint.poll failed` gives the reason. Run `submittals sharepoint-check` as above: a failed token
step = expired or wrong client secret (rotate it, table above); a failed site step = the permission on the site was
removed (IT grants `Sites.Selected` again). Nothing is lost while it is stopped: the next good poll picks up every change,
and once a day the folders are read in full (ADR-0008 A4).

## Clean start after UAT
There is no staging environment: UAT runs on production, then everything UAT created is deleted before users are invited
(docs/ops/uat-checklist.md, section H). `scripts/ops/clean-start.sh` (in the image as `submittals clean-start`) deletes
ALL data: database emptied as `innovo_migrator` (`docs/ops/db-reset.sql`; roles and grants stay) and migrated again,
file storage emptied (Blob soft delete keeps files 30 days), first administrator created again with a new one-time
password. UAT accounts are named `uat.<role>@<domain>` (uat-checklist A2); the script refuses if any OTHER non-admin
account has ever signed in (real users worked here), lists the `uat.*` accounts and the counts it will delete, and
requires a human to type the site host in an interactive terminal (no environment bypass, refuses without a TTY). The
session output (counts, typed confirmation, times) is the trace of the run; keep it with the go-live records.
```bash
az containerapp update -g $RG -n $P-worker --min-replicas 0 --max-replicas 1   # stop the worker
az containerapp exec -g $RG -n $P-api --command sh
# inside: asks for the innovo_migrator URL (hidden), shows the counts, asks the site host and the admin e-mail
submittals clean-start
exit
az containerapp update -g $RG -n $P-worker --min-replicas 1 --max-replicas 1   # worker back
# then restart api and worker (section "Rotate secrets", the restart loop)
```
Compose: `$C stop worker && $C run --rm api clean-start && $C up -d`. Afterwards: sign in with the new one-time
password. After the first real import, recreate the smoke user as a **Viewer of one real project** and update the
environment variable `SMOKE_USER_EMAIL` and secret `SMOKE_USER_PASSWORD` (uat-checklist H5); until then the deploy
smoke step is skipped. The storage emptying is verified on Azure only (it was not testable before).

## Reset a lost administrator password (break-glass)
`az containerapp exec -g $RG -n $P-api --command sh`, then `submittals admin-reset --email <email>` (asks for the innovo_migrator
URL like the seed; prints a new one-time password and signs that account out everywhere).

## On-prem fallback: one Linux VM with Docker (ADR-0002)
Copy `submittals-deploy-<tag>.tar.gz` from the GitHub release, create `.env.prod` (compose values + the four database
passwords, hex) and `app.env` (API settings from `.env.example`) as described in the header of `docker-compose.prod.yml`,
`chmod 600` both, then:
```bash
C="docker compose -f docker-compose.prod.yml --env-file .env.prod"
$C pull                 # or: docker load -i submittals-images-<tag>.tar.gz
$C up -d                # db-roles -> migrate -> api, worker -> web -> caddy
$C run --rm api admin-create --email <name>@innovogroup.com   # once; URL asked:
                        #   postgresql://innovo_migrator:<DB_MIGRATOR_PASSWORD>@postgres:5432/innovo_submittals
```
Upgrade / rollback: change `APP_TAG`, `$C up -d`. Role password rotation: edit `.env.prod`, `$C up -d` (db-roles re-applies
them). Backup, nightly from cron, plus the `storage` volume in the VM backup:
`$C exec -T postgres pg_dump -U postgres -Fc innovo_submittals > backups/$(date +%F).dump`.
