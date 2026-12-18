#!/usr/bin/env bash
# Roll a release tag out to Azure Container Apps (ADR-0018). Used by .github/workflows/deploy-azure.yml and by hand
# (docs/ops/runbook.md). Needs: az CLI logged in (az login / OIDC), the containerapp extension, curl.
#
#   infra/azure/deploy.sh --resource-group <rg> --tag v1.2.1 --image-prefix ghcr.io/<org>/innovo-submittals \
#                         [--name-prefix submittals] [--health-url https://submittals.innovogroup.com/api/ready | none]
#
# Steps: 1 remember the running images  2 run the migrate job with the new api image and wait for it
#        3 update api, worker, web to the new tag (new revisions)  4 wait until each new revision is ready
#        5 GET /api/ready through the public web address (200 and nothing degraded: DB + storage)  6 on any failure in 3-5: put the previous images back.
# Database migrations are NOT reverted by the rollback: they must stay backward compatible with the previous release
# (expand / contract, docs/ops/runbook.md). A failed migration stops before any app changes.
set -euo pipefail

name_prefix=submittals
resource_group=""
tag=""
image_prefix=""
health_url=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --resource-group|-g) resource_group="$2"; shift 2 ;;
    --tag) tag="$2"; shift 2 ;;
    --image-prefix) image_prefix="$2"; shift 2 ;;
    --name-prefix) name_prefix="$2"; shift 2 ;;
    --health-url) health_url="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$resource_group" ] && [ -n "$tag" ] && [ -n "$image_prefix" ] || {
  echo "usage: $0 --resource-group <rg> --tag <vX.Y.Z> --image-prefix <registry/org/innovo-submittals>" >&2
  exit 2
}

api_app="${name_prefix}-api"
worker_app="${name_prefix}-worker"
web_app="${name_prefix}-web"
migrate_job="${name_prefix}-migrate"
api_image="${image_prefix}-api:${tag}"
web_image="${image_prefix}-web:${tag}"
# Unique revision suffix per rollout: lower-case letters, digits and '-' only.
suffix="$(printf '%s' "$tag" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9' '-')-$(date -u +%m%d%H%M%S)"

log() { printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

current_image() { az containerapp show -g "$resource_group" -n "$1" --query 'properties.template.containers[0].image' -o tsv; }

wait_ready() { # app name; waits until the latest revision is the latest READY revision
  local app="$1" latest ready state
  for _ in $(seq 1 60); do
    latest="$(az containerapp show -g "$resource_group" -n "$app" --query 'properties.latestRevisionName' -o tsv)"
    ready="$(az containerapp show -g "$resource_group" -n "$app" --query 'properties.latestReadyRevisionName' -o tsv)"
    state="$(az containerapp revision show -g "$resource_group" -n "$app" --revision "$latest" \
      --query 'properties.provisioningState' -o tsv 2>/dev/null || echo unknown)"
    if [ "$latest" = "$ready" ] && [ "$state" = "Provisioned" ]; then log "$app: revision $latest ready"; return 0; fi
    if [ "$state" = "Failed" ]; then log "$app: revision $latest failed to provision"; return 1; fi
    sleep 10
  done
  log "$app: revision $latest not ready after 10 minutes"
  return 1
}

check_health() { # /api/ready: 200 = api up and PostgreSQL answers; "degraded" names the parts that do not, e.g. storage
  local url="$1" body
  for _ in $(seq 1 30); do
    # A running app stays in service without its file storage, but a new release must not go out with it broken.
    if body="$(curl -fsS --max-time 15 "$url")"; then
      case "$body" in
        *'"degraded"'*) log "not ready yet: $body" ;;
        *) log "ready: $url"; return 0 ;;
      esac
    fi
    sleep 10
  done
  log "health check failed: $url"
  return 1
}

# 1. What runs now (for the rollback).
prev_api="$(current_image "$api_app")"
prev_worker="$(current_image "$worker_app")"
prev_web="$(current_image "$web_app")"
log "running now: api=$prev_api worker=$prev_worker web=$prev_web"
log "rolling out: $tag"

# 2. Migrations first, with the NEW image. Failure = stop, nothing else changed.
az containerapp job update -g "$resource_group" -n "$migrate_job" --image "$api_image" --output none
execution="$(az containerapp job start -g "$resource_group" -n "$migrate_job" --query name -o tsv)"
log "migration job started: $execution"
status=Running
for _ in $(seq 1 90); do
  status="$(az containerapp job execution show -g "$resource_group" -n "$migrate_job" \
    --job-execution-name "$execution" --query 'properties.status' -o tsv)"
  case "$status" in Succeeded|Failed|Stopped|Degraded) break ;; esac
  sleep 10
done
if [ "$status" != "Succeeded" ]; then
  log "migration $execution ended with status '$status'; apps NOT updated. Logs: runbook 'Read the logs'."
  exit 1
fi
log "migration succeeded"

rollback() {
  log "ROLLBACK to the previous images"
  az containerapp update -g "$resource_group" -n "$api_app" --image "$prev_api" --revision-suffix "rb-$suffix" --output none || true
  az containerapp update -g "$resource_group" -n "$worker_app" --image "$prev_worker" --revision-suffix "rb-$suffix" --output none || true
  az containerapp update -g "$resource_group" -n "$web_app" --image "$prev_web" --revision-suffix "rb-$suffix" --output none || true
  wait_ready "$api_app" || true
  wait_ready "$web_app" || true
  log "rollback done; investigate before trying again"
  exit 1
}

# 3-4. API first (web forwards /api to it), then worker, then web.
for pair in "$api_app=$api_image" "$worker_app=$api_image" "$web_app=$web_image"; do
  app="${pair%%=*}"
  image="${pair#*=}"
  log "$app -> $image"
  az containerapp update -g "$resource_group" -n "$app" --image "$image" --revision-suffix "$suffix" --output none \
    || rollback
  wait_ready "$app" || rollback
done

# 5. End-to-end health through the public address (web ingress -> Next proxy -> api -> PostgreSQL).
if [ -z "$health_url" ]; then
  health_url="https://$(az containerapp show -g "$resource_group" -n "$web_app" \
    --query 'properties.configuration.ingress.fqdn' -o tsv)/api/ready"
fi
if [ "$health_url" = "none" ]; then
  log "public health check skipped (--health-url none, e.g. the web app only allows company IP ranges)"
else
  check_health "$health_url" || rollback
fi

log "release $tag is live"
