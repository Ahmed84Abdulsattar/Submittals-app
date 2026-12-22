#!/usr/bin/env bash
# Monitoring & logging validation on Azure ("run on Azure"). Read-only except for 30 failed sign-ins
# against a non-existent account (they fire the sign-in-failures alert on purpose; nobody is locked out).
#   bash docs/testing/operations/azure-monitoring-check.sh <resource-group> https://<site> [name-prefix]
# Needs: az (logged in; Reader on the resource group + Log Analytics Reader; extension: az extension add -n log-analytics),
# curl. Prints PASS / FAIL per check; exit 1 if any check failed.
set -euo pipefail
rg="${1:?resource group}"; site="${2:?https://<site>}"; p="${3:-submittals}"
run="ops-check-$(date -u +%m%d%H%M%S)"
fail=0
check() { if [ "$2" = "ok" ]; then echo "PASS  $1"; else echo "FAIL  $1 ($2)"; fail=1; fi; }

# 1. Alert rules and action group exist (Bicep monitoring module).
metric=$(az resource list -g "$rg" --resource-type Microsoft.Insights/metricAlerts --query "length(@)" -o tsv)
logq=$(az resource list -g "$rg" --resource-type Microsoft.Insights/scheduledQueryRules --query "length(@)" -o tsv)
receivers=$(az monitor action-group show -g "$rg" -n "$p-alerts" --query "length(emailReceivers)" -o tsv)
if [ "$metric" -ge 17 ]; then check "metric alerts: $metric" ok; else check "metric alerts" "found $metric, expected >= 17"; fi
if [ "$logq" -ge 5 ]; then check "log alerts: $logq" ok; else check "log alerts" "found $logq, expected >= 5"; fi
if [ "$receivers" -ge 1 ]; then check "action group e-mail receivers: $receivers" ok; else check "action group" "no e-mail receiver"; fi

# 2. Traffic with known request ids: health, readiness, 30 failed sign-ins (unknown account, rate limit is 100 / 15 min).
if curl -fsS -o /dev/null -H "x-request-id: $run-ready" "$site/api/ready"; then check "GET /api/ready" ok; else check "GET /api/ready" "not 200"; fi
for i in $(seq -w 1 30); do
  curl -s -o /dev/null -X POST "$site/api/auth/login" -H 'content-type: application/json' -H "origin: $site" \
    -H "x-request-id: $run-login-$i" -d '{"email":"monitoring.check@innovogroup.com","password":"Not-The-Password-1!"}'
done
echo "Waiting 6 minutes for log ingestion ..."; sleep 360

# 3. The lines arrived as JSON with request id, level and status; no e-mail address or password in the logs.
ws=$(az monitor log-analytics workspace show -g "$rg" -n "$p-logs" --query customerId -o tsv)
q() { az monitor log-analytics query -w "$ws" --analytics-query "$1" --query "[0].n" -o tsv; }
base="ContainerAppConsoleLogs_CL | where TimeGenerated > ago(30m) and ContainerAppName_s == '$p-api'"
lines=$(q "$base | where Log_s contains '$run' | extend j = parse_json(Log_s) | where isnotempty(j.requestId) and isnotempty(j.level) and isnotempty(j.status) | summarize n = count()")
if [ "$lines" -ge 31 ]; then check "request lines with requestId/level/status: $lines" ok; else check "request lines" "found $lines, expected 31"; fi
leaks=$(q "$base | where Log_s contains 'monitoring.check' or Log_s contains 'Not-The-Password' | summarize n = count()")
if [ "$leaks" = "0" ]; then check "no e-mail / password in the logs" ok; else check "redaction" "$leaks lines contain the e-mail or password"; fi
pii=$(q "ContainerAppConsoleLogs_CL | where TimeGenerated > ago(1d) and Log_s matches regex @'[A-Za-z0-9._%+-]+@innovogroup\\.com' | summarize n = count()")
if [ "$pii" = "0" ]; then check "no @innovogroup.com address in any app log (24 h)" ok; else check "personal data" "$pii lines"; fi

echo "Next (by hand): within ~20 minutes the alert '$p-sign-in-failures' fires and its e-mail arrives;"
echo "  Monitor -> Alerts shows it; it resolves by itself 15-30 minutes later. Action group -> Test sends a test e-mail."
echo "  Request tracing: run the first query of docs/ops/monitoring.md with id $run-login-01."
exit "$fail"
