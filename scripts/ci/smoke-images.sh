#!/usr/bin/env bash
# Smoke test of the two release images (ADR-0018). ci.yml runs it on images that are never pushed; release.yml runs it on
# the pushed images before the GitHub release is published (deploy-azure.yml deploys only a tag with a published release).
#   scripts/ci/smoke-images.sh <api-image> <web-image>
# Checks what unit tests cannot see: the musl native modules load inside the image, the Prisma CLI and the compiled
# operations CLIs (db.js, sharepoint-check.js), psql and the role script are present, the API refuses to start without configuration (exit 78, config validated before Nest), the
# containers run as a non-root user, and the web server answers.
set -euo pipefail
api_image="$1"
web_image="$2"
web_port="${SMOKE_WEB_PORT:-3300}"

step() { printf '\n== %s\n' "$*"; }

step "api: runs as non-root"
user="$(docker run --rm --entrypoint id "$api_image" -u)"
[ "$user" != "0" ] || { echo "api image runs as root"; exit 1; }

step "api: native modules load (sharp, argon2) and Prisma CLI is present"
docker run --rm --entrypoint node "$api_image" --input-type=module \
  -e "await import('sharp'); await import('@node-rs/argon2'); console.log('native modules ok')"
docker run --rm --entrypoint node "$api_image" node_modules/prisma/build/index.js --version

step "api: compiled entry points present"
docker run --rm --entrypoint sh "$api_image" -c \
  'for f in dist/main.js dist/worker.js dist/db.js dist/sharepoint-check.js ops/db-roles.sql ops/db-reset.sql ops/clean-start.sh ops/empty-storage.mjs; do test -f "$f" || { echo "missing $f"; exit 1; }; done; psql --version'

step "api: refuses to start without configuration (exit 78)"
set +e
docker run --rm "$api_image" api
code=$?
set -e
[ "$code" -eq 78 ] || { echo "expected exit code 78, got $code"; exit 1; }

step "web: runs as non-root, ships no source maps"
user="$(docker run --rm --entrypoint id "$web_image" -u)"
[ "$user" != "0" ] || { echo "web image runs as root"; exit 1; }
docker run --rm --entrypoint sh "$web_image" -c   'test -z "$(find apps/web/.next/static -name "*.map" | head -1)" && echo ok'

step "web: serves /healthz"
container="$(docker run -d -p "127.0.0.1:${web_port}:3000" "$web_image")"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${web_port}/healthz"; then echo "web ok"; exit 0; fi
  sleep 2
done
docker logs "$container"
echo "web did not answer on /healthz"
exit 1
