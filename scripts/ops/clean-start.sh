#!/bin/sh
# Clean start after UAT (no staging environment; docs/ops/runbook.md "Clean start after UAT"). Runs INSIDE the api
# container, from an interactive terminal only:
#   Azure:    az containerapp exec -g $RG -n $P-api --command sh      then   submittals clean-start
#   compose:  docker compose -f docker-compose.prod.yml --env-file .env.prod run --rm api clean-start
# It deletes ALL application data: the database is emptied back to "before the first migration" as innovo_migrator
# (docs/ops/db-reset.sql; roles, grants and default privileges stay), migrated again (+ pg-boss + reference lists), the
# file storage (Blob container or local volume) is emptied, and the first administrator is created again with a new
# one-time password (printed once, here). Refuses unless:
#   - stdin is a terminal and a human types the site host (the host of ALLOWED_ORIGINS[0]); there is no bypass;
#   - no non-admin account has ever signed in except UAT accounts, named uat.<role>@<domain> (uat-checklist A2):
#     any other signed-in non-admin means real users have worked here.
# Everything it shows and the typed confirmation go to stdout, so the exec session keeps a trace of who ran what.
# Stop the worker first (Azure: az containerapp update -g $RG -n $P-worker --min-replicas 0 --max-replicas 1;
# compose: stop worker) and restart api + worker afterwards.
set -eu
cd /app

say() { printf '[clean-start] %s\n' "$*"; }
die() { say "REFUSED: $*"; exit 1; }

[ -t 0 ] || die "stdin is not a terminal: a clean start must be typed by a human (no scripted runs)"

site="${ALLOWED_ORIGINS%%,*}"
site="${site#https://}"
site="${site%%/*}"
[ -n "$site" ] || die "ALLOWED_ORIGINS is not set in this container (run it in the api container)"

jobs_schema="${JOBS_SCHEMA:-pgboss}"
case "$jobs_schema" in
  [a-z_]*) ;;
  *) die "JOBS_SCHEMA must be a lower-case SQL identifier" ;;
esac
case "$jobs_schema" in
  *[!a-z0-9_]*) die "JOBS_SCHEMA must be a lower-case SQL identifier" ;;
esac

if [ -z "${SEED_DATABASE_URL:-}" ]; then
  printf 'Connection URL of innovo_migrator (input hidden): '
  stty -echo 2>/dev/null || true
  read -r SEED_DATABASE_URL
  stty echo 2>/dev/null || true
  printf '\n'
fi
[ -n "$SEED_DATABASE_URL" ] || die "no connection URL given"

# Row-level security (ADR-0019): the migrator's tables FORCE RLS; the SYSTEM role sees everything.
sql() {
  PGOPTIONS='-c app.user_role=SYSTEM -c lock_timeout=10s' \
    psql "$SEED_DATABASE_URL" -v ON_ERROR_STOP=1 -X -q -v jobs_schema="$jobs_schema" "$@"
}

real_users="$(sql -tA -c "SELECT string_agg(email, ', ' ORDER BY email) FROM users
  WHERE role <> 'ADMIN' AND last_login_at IS NOT NULL AND email !~ '^uat\.'")"
[ -z "$real_users" ] || die "non-UAT user(s) have signed in, this is not a UAT-only database: $real_users"

say "operator session: $(date -u +%Y-%m-%dT%H:%M:%SZ), site $site, database $(sql -tA -c 'SELECT current_database()'), jobs schema $jobs_schema"
say "this DELETES everything below:"
sql -c "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM projects) AS projects"
say "UAT accounts that will be deleted:"
sql -c "SELECT email, role, last_login_at FROM users WHERE email ~ '^uat\.' ORDER BY email"
# Through stdin, not -c: psql interpolates :'jobs_schema' (quoted literal) only in scripts.
sql <<'SQL'
SELECT schemaname AS schema, relname AS table, n_live_tup AS rows FROM pg_stat_user_tables
 WHERE schemaname IN ('public', :'jobs_schema') AND n_live_tup > 0 ORDER BY n_live_tup DESC LIMIT 20;
SQL
node ops/empty-storage.mjs --count

printf 'Type the site host (%s) to delete all of it: ' "$site"
read -r confirm
say "typed confirmation: '$confirm'"
[ "$confirm" = "$site" ] || die "confirmation does not match '$site'"

printf 'E-mail of the first administrator to create afterwards: '
read -r admin_email
[ -n "$admin_email" ] || die "no administrator e-mail given"
say "new first administrator: $admin_email"

say "1/4 emptying the database"
sql -f ops/db-reset.sql
say "2/4 migrating again"
DATABASE_URL="$SEED_DATABASE_URL" submittals migrate
say "3/4 emptying the file storage"
node ops/empty-storage.mjs --delete
say "4/4 first administrator"
DATABASE_URL="$SEED_DATABASE_URL" node --enable-source-maps dist/db.js admin:create --email "$admin_email"
say "done $(date -u +%Y-%m-%dT%H:%M:%SZ). Restart api and worker (runbook). After the first real import, recreate the"
say "smoke Viewer (one project) and update SMOKE_USER_EMAIL / SMOKE_USER_PASSWORD (uat-checklist H5)."
