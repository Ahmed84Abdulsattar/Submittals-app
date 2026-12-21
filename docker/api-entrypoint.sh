#!/bin/sh
# Entry point of the api image (apps/api/Dockerfile, ADR-0018, ADR-0019): one image, several commands.
#   submittals api                     HTTP API (default)                  DATABASE_URL = runtime login innovo_api
#   submittals worker                  pg-boss worker (no HTTP server)     DATABASE_URL = runtime login innovo_worker
#   submittals migrate                 schema migrations, then exit        DATABASE_URL = innovo_migrator
#                                      (prisma migrate deploy -> pg-boss migrate -> reference lists; prints no password)
#   submittals db-roles                create / update the database roles  ADMIN_DATABASE_URL = server admin,
#                                      DB_MIGRATOR_PASSWORD, DB_API_PASSWORD, DB_WORKER_PASSWORD (docs/ops/db-roles.sql)
#   submittals admin-create --email <a> [--name "<n>"]   first administrator, one-time password printed ONCE here
#   submittals admin-reset [--email <a>]                 break-glass reset of an administrator password, printed ONCE
#   submittals sharepoint-check        read-only SharePoint app-mode check with this container's settings
#   submittals register-index          rebuild the stored register index of every stale log (ADR-0029), then exit
#   submittals clean-start             clean start after UAT: deletes ALL data (scripts/ops/clean-start.sh)
#   submittals <anything else>         run that command as is (e.g. sh)
# admin-create / admin-reset run as innovo_migrator and ask for its connection URL (hidden input) unless
# SEED_DATABASE_URL is set, so the api container never holds the migrator secret. Run them from an interactive
# terminal only (az containerapp exec / docker compose run), never as a job whose output goes to central logs.
# The database CLI itself is `node dist/db.js <migrate | migrate:status | seed | admin:create | admin:reset>`.
set -eu
cd /app

command="${1:-api}"
[ "$#" -gt 0 ] && shift

need() { # variable names that must be set
  for name in "$@"; do
    eval "value=\${$name:-}"
    [ -n "$value" ] || { echo "[$command] $name is not set" >&2; exit 78; }
  done
}

migrator_url() {
  if [ -z "${SEED_DATABASE_URL:-}" ]; then
    printf 'Connection URL of innovo_migrator (input hidden): ' >&2
    stty -echo 2>/dev/null || true
    read -r SEED_DATABASE_URL
    stty echo 2>/dev/null || true
    printf '\n' >&2
  fi
  [ -n "$SEED_DATABASE_URL" ] || { echo "[$command] no connection URL given" >&2; exit 78; }
  export DATABASE_URL="$SEED_DATABASE_URL"
}

case "$command" in
  api)
    exec node --enable-source-maps dist/main.js "$@"
    ;;
  worker)
    exec node --enable-source-maps dist/worker.js "$@"
    ;;
  migrate)
    need DATABASE_URL
    echo "[migrate] image ${APP_VERSION:-dev} (${GIT_SHA:-unknown}): prisma migrate deploy"
    node --enable-source-maps dist/db.js migrate
    echo "[migrate] pg-boss schema ${JOBS_SCHEMA:-pgboss}"
    PGBOSS_DATABASE_URL="$DATABASE_URL" PGBOSS_SCHEMA="${JOBS_SCHEMA:-pgboss}" node node_modules/pg-boss/dist/cli.js migrate
    echo "[migrate] reference lists"
    exec node --enable-source-maps dist/db.js seed
    ;;
  db-roles)
    need ADMIN_DATABASE_URL DB_MIGRATOR_PASSWORD DB_API_PASSWORD DB_WORKER_PASSWORD
    exec psql "$ADMIN_DATABASE_URL" -v ON_ERROR_STOP=1 -X -q \
      -v migrator_password="$DB_MIGRATOR_PASSWORD" \
      -v api_password="$DB_API_PASSWORD" \
      -v worker_password="$DB_WORKER_PASSWORD" \
      -v jobs_schema="${JOBS_SCHEMA:-pgboss}" \
      -f ops/db-roles.sql
    ;;
  admin-create)
    migrator_url
    exec node --enable-source-maps dist/db.js admin:create "$@"
    ;;
  admin-reset)
    migrator_url
    exec node --enable-source-maps dist/db.js admin:reset "$@"
    ;;
  sharepoint-check)
    exec node --enable-source-maps dist/sharepoint-check.js "$@"
    ;;
  register-index)
    exec node --enable-source-maps dist/register-index.js "$@"
    ;;
  clean-start)
    exec sh ops/clean-start.sh "$@"
    ;;
  *)
    exec "$command" "$@"
    ;;
esac
