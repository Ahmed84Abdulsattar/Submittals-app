# Monitoring and logging — Submittals platform on Azure (ADR-0018)

`RG` = resource group, `P` = name prefix (default `submittals`). Bicep: `infra/azure/modules/monitoring.bicep`,
`log-alerts.bicep`, `availability.bicep`; switches: `param monitoring` in `main.bicep` (on by default). The app sends no
e-mail (D62): **Azure Monitor** sends the alert e-mails itself, through the action group `$P-alerts`.

## What is collected
| Source | Where (Log Analytics `$P-logs`) | Contents |
|---|---|---|
| api, worker stdout | `ContainerAppConsoleLogs_CL` (`Log_s` = one JSON line) | pino JSON: `level` (`info`/`warn`/`error`/`fatal`), `time`, `msg`; per request `msg = "request"` with `requestId`, `method`, `path` (no query string), `status`, `durationMs`, `userId` (signed in only); errors with `err.type`, `err.message`, `err.stack`, `requestId` |
| web stdout | same table, `ContainerAppName_s == "$P-web"` | Next.js server output (not JSON); server render errors carry Next's `digest` |
| Container Apps platform | `ContainerAppSystemLogs_CL` | revision / replica events: probe failures, restarts, scaling, image pulls |
| PostgreSQL (diagnostic setting) | `AzureDiagnostics` (`Category == "PostgreSQLLogs"`), `AzureMetrics` | server log (errors, failed authentications), all metrics |
| Blob storage (diagnostic setting) | `StorageBlobLogs`, `AzureMetrics` | writes and deletes (reads optional: `logBlobReads`), transaction metrics |
| Platform metrics | Azure Monitor metrics (no workspace cost) | Container Apps `Requests`, `RestartCount`, `CpuPercentage`, `MemoryPercentage`, `Replicas`; PostgreSQL and storage metrics |

**Never in the logs** (redaction in `apps/api/src/common/logging/logger.ts`, verified 25 Nov 2026, see
the production-mode log check): cookies, `authorization`, `x-csrf-token`, `set-cookie`, any `password` /
`token` / `secret` / connection-string field; in production also e-mail addresses (`email`, `to`). Request bodies are not
logged at all. The **audit trail and sign-in attempts live in PostgreSQL** (`audit_log`, append-only; `login_attempts`),
not in Log Analytics. Access: give Log Analytics Reader on `$P-logs` to the team only (request lines hold user ids).

## Alerts (e-mail to `monitoring.alertEmails`)
| Alert | Signal | Default threshold | Severity | First look |
|---|---|---|---|---|
| `$P-web-5xx`, `$P-api-5xx` | metric `Requests`, `statusCodeCategory = 5xx` | > 10 in 5 min | 1 | "Errors of the last hour" below |
| `$P-api-5xx-rate` | log: share of 5xx in api request lines (probes excluded) | > 5 % with >= 20 requests / 15 min | 1 | same |
| `$P-{web,api,worker}-restarts` | metric `RestartCount` (max) | > 0 in 15 min | 2 | "Replica events" below; exit code 78 = configuration |
| `$P-{web,api,worker}-cpu` / `-memory` | metrics `CpuPercentage` / `MemoryPercentage` (avg) | > 80 % / > 85 % for 15 min | 2 | workbook; raise `cpu` / `memory` or `maxReplicas` (apps.bicep) |
| `$P-readiness-failures` | log: probe failures + `/api/ready` not 200 | > 5 in 15 min | 1 | `/api/ready` names what is down; `storage` alone answers 200 with `degraded` and logs an error line |
| `$P-pg-alive` | metric `is_db_alive` (min) | < 1 for 5 min | 0 | Azure portal -> server -> Resource health |
| `$P-pg-cpu`, `-pg-storage`, `-pg-connections` | `cpu_percent`, `storage_percent`, `active_connections` | > 80 %, > 85 %, > 200 | 2 | workbook PostgreSQL chart; SKU / storage parameters |
| `$P-pg-failed-connections` | `connections_failed` | > 10 in 15 min | 1 | "Failed database logins" below (after a password rotation: restart the apps) |
| `$P-pg-cpu-credits` (Burstable only) | `cpu_credits_remaining` (avg) | < 30 | 2 | sustained load: move to General Purpose `Standard_D2ds_v5` |
| `$P-storage-availability` | storage `Availability` | < 99 % for 15 min | 1 | Azure status page; storage firewall (`restrictStorageToVnet`) |
| `$P-sign-in-failures` | log: 401 / 423 / 429 on sign-in + any 429 | > 25 in 15 min | 2 | "Security events" below |
| `$P-permission-denied` | log: `permission denied` / row-level security in api or worker | > 0 | 1 | a migration missed a GRANT, or code ran outside its RLS context (ADR-0019) |
| `$P-app-errors` | log: `level` error / fatal in api + worker | > 5 in 15 min | 2 | "Errors of the last hour" below |
| `$P-sharepoint-poll-failures` | log: failed job `integrations/sharepoint.poll` in the worker | > 1 in 15 min | 2 | Import page "Needs your attention"; runbook "SharePoint sync stopped" |
| `$P-availability` (optional) | standard test `GET https://<site>/api/ready` from 3 locations | 2 locations failing | 0 | the site is down from the internet (DNS, certificate, ingress) |

Log alerts run every 5 minutes over the last 15 minutes and resolve themselves. Thresholds are parameters of the two
modules. Test the e-mail path once after go-live: Azure portal -> Monitor -> Alerts -> Action groups -> `$P-alerts` ->
**Test**. A rollout causes a few 503 on `/api/ready` while old replicas drain (below the readiness threshold).
Overload (D68) also shows up in the two 5xx alerts: the portfolio routes and a database-pool wait over
`DATABASE_POOL_WAIT_MS` answer **503 `SERVICE_BUSY`** (`Retry-After: 5`; health probes are never limited). If the 5xx
lines are mostly 503 on portfolio paths with no error line, it is capacity, not a bug: check the connection budget and
limits in `infra/azure/README.md` ("Sizing") before raising `capacity` or `apiMaxReplicas`.

## Workbook
Azure portal -> Monitor -> Workbooks -> **`$P operations`**: api requests by status class, p50 / p95 / p99 duration,
slowest routes, error lines, failed sign-ins and 429, replica events, CPU / memory / replicas / restarts of the three
apps, PostgreSQL metrics and errors, Blob availability, transactions and deletes. Source:
`infra/azure/monitoring/workbook.json` (deployed with the app names filled in).

## KQL — request tracing
The web error page shows a **reference**: for an API failure it is the API's `x-request-id`, which is also on the api's
log line. (`web-xxxxxxxx` = an error inside the browser, not logged on the server; a Next.js `digest` = a server render
error, search the web app's log for it.)
```kusto
// Everything logged for one request id (api request line, error line with stack)
let id = "c88da242-e411-431a-88b4-70a3fe7a889f";
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(30d) and ContainerAppName_s in ("submittals-api", "submittals-worker")
| where Log_s contains id
| extend j = parse_json(Log_s)
| project TimeGenerated, app = ContainerAppName_s, revision = RevisionName_s, level = tostring(j.level),
          msg = tostring(j.msg), method = tostring(j.method), path = tostring(j.path), status = toint(j.status),
          durationMs = toint(j.durationMs), userId = tostring(j.userId), error = tostring(j.err.message),
          stack = tostring(j.err.stack)
| order by TimeGenerated asc
```
```kusto
// Errors of the last hour with their request id
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(1h) and ContainerAppName_s in ("submittals-api", "submittals-worker")
| extend j = parse_json(Log_s)
| where tostring(j.level) in ("error", "fatal")
| project TimeGenerated, app = ContainerAppName_s, msg = tostring(j.msg), requestId = tostring(j.requestId),
          context = tostring(j.context), error = tostring(j.err.message)
| order by TimeGenerated desc
```
```kusto
// What one user did (user id from the Users page / audit_log.actor_id)
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(7d) and ContainerAppName_s == "submittals-api"
| extend j = parse_json(Log_s)
| where tostring(j.userId) == "<user uuid>"
| project TimeGenerated, method = tostring(j.method), path = tostring(j.path), status = toint(j.status),
          durationMs = toint(j.durationMs), requestId = tostring(j.requestId)
| order by TimeGenerated desc
```
```kusto
// Replica events: restarts, probe failures, exit codes (78 = invalid configuration; the log names the variables)
ContainerAppSystemLogs_CL
| where TimeGenerated > ago(1d) and ContainerAppName_s startswith "submittals-"
| project TimeGenerated, app = ContainerAppName_s, revision = RevisionName_s, reason = Reason_s, type = Type_s, Log_s
| order by TimeGenerated desc
```

## Audit trail lookups (PostgreSQL)
`audit_log` (who did what: `user.*`, `correction.*`, `snapshot.closed`, `sync.hold.*`, `import.*`, `project.*`,
`issue.*`, `lesson.*`, `attachment.*`, `legacy.switched` ...) and `login_attempts` (every sign-in, with reason
`WRONG_PASSWORD`, `UNKNOWN_EMAIL`, lockout ...) are protected by row-level security. Read them from the api container
(it has `psql`) as `innovo_migrator`, **read-only** and as the SYSTEM context:
```bash
az containerapp exec -g $RG -n $P-api --command sh
PGOPTIONS='-c app.user_role=SYSTEM -c default_transaction_read_only=on' \
  psql "postgresql://innovo_migrator@<postgresFqdn>:5432/innovo_submittals?sslmode=require"   # password asked
```
```sql
-- Last 50 audit entries, with the actor's e-mail
SELECT a.created_at, u.email AS actor, a.action, a.entity_type, a.entity_id, a.reason, a.ip
FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
ORDER BY a.created_at DESC LIMIT 50;
-- History of one record (e.g. a submittal row or a user)
SELECT created_at, action, actor_id, before, after, reason FROM audit_log
WHERE entity_type = '<type>' AND entity_id = '<id>' ORDER BY created_at;
-- Failed sign-ins of the last 24 h by address
SELECT ip, count(*) AS failed, count(DISTINCT email) AS emails, max(attempted_at) AS last
FROM login_attempts WHERE NOT succeeded AND attempted_at > now() - interval '24 hours'
GROUP BY ip ORDER BY failed DESC;
```
To connect an audit entry with its requests: take `actor_id` and `created_at`, then run "What one user did" for a few
minutes around that time.

## KQL — security events
```kusto
// Failed sign-ins, lockouts and rate limiting per 15 minutes (client IPs: login_attempts in PostgreSQL)
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(1d) and ContainerAppName_s == "submittals-api"
| extend j = parse_json(Log_s)
| where tostring(j.msg) == "request"
| extend path = tostring(j.path), status = toint(j.status)
| where path in ("/api/auth/login", "/api/auth/change-password") and status in (401, 423, 429)
| summarize failures = countif(status == 401), locked = countif(status == 423), limited = countif(status == 429)
    by bin(TimeGenerated, 15m)
```
```kusto
// Refused requests: 401 (not signed in), 403 (role / project not allowed, CSRF or origin refused)
ContainerAppConsoleLogs_CL
| where TimeGenerated > ago(1d) and ContainerAppName_s == "submittals-api"
| extend j = parse_json(Log_s)
| where tostring(j.msg) == "request" and toint(j.status) in (401, 403)
| summarize count() by status = toint(j.status), path = tostring(j.path), userId = tostring(j.userId)
| order by count_ desc
```
```kusto
// Database: grants / RLS refusals in the apps, failed database logins on the server
union isfuzzy=true
  (ContainerAppConsoleLogs_CL | where ContainerAppName_s in ("submittals-api", "submittals-worker")
     | where Log_s has "permission denied" or Log_s has "row-level security" | project TimeGenerated, source = ContainerAppName_s, Log_s),
  (AzureDiagnostics | where Category == "PostgreSQLLogs" and Message has "authentication failed"
     | project TimeGenerated, source = "postgres", Log_s = Message)
| order by TimeGenerated desc
```
```kusto
// Blob deletes (the app deletes on attachment / photo removal and project delete; anything else is suspicious)
StorageBlobLogs
| where TimeGenerated > ago(7d) and OperationName == "DeleteBlob"
| summarize deletes = count() by bin(TimeGenerated, 1h), CallerIpAddress, AuthenticationType
```

## Application Insights (decision, 25 Nov 2026)
Not added to the app. Container Apps' managed OpenTelemetry agent and Application Insights only receive what the app
emits through an OpenTelemetry SDK (traces, dependencies); without one they add nothing, and adding the SDK means new
npm dependencies (not in scope). The api's JSON request log already gives per-request status, duration, user and request
id; platform metrics give CPU, memory, restarts and request counts. If distributed traces are wanted later: an ADR, the
`@opentelemetry/auto-instrumentations-node` packages loaded through `NODE_OPTIONS`, and the environment's
`appInsightsConfiguration` + `openTelemetryConfiguration` in `environment.bicep`. Without an SDK, the optional
**availability test** (`monitoring.availabilityTest = true`) uses an Application Insights resource for an outside-in check.

## On-prem fallback (compose)
The same JSON lines are on `docker compose logs api worker`; ship them with the VM's log agent (e.g. Azure Monitor Agent
or the company's syslog / SIEM) and alert on the same filters (`"level":"error"`, `"status":5..`, `permission denied`).
