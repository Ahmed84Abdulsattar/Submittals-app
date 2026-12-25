# syntax=docker/dockerfile:1.7
#
# One image for the API, the worker and the database jobs (ADR-0002, ADR-0014, ADR-0018, ADR-0019).
# Build from the repo root:   docker build -f apps/api/Dockerfile -t submittals-api .
# Commands (docker/api-entrypoint.sh):
#   api (default) | worker | migrate | db-roles | admin-create | admin-reset | sharepoint-check | register-index | clean-start | sh
# No secret is baked in: every setting comes from the environment at run time (apps/api/src/platform/config).
# Base images are pinned by digest (security review D3); Dependabot (.github/dependabot.yml) proposes the bumps.

# ---------------------------------------------------------------------------------------------------------------------
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CI=true
ENV PATH=$PNPM_HOME:$PATH
# openssl: Prisma's schema engine (migrate) on musl needs libssl.
RUN apk add --no-cache openssl && corepack enable pnpm
WORKDIR /repo

# ---------------------------------------------------------------------------------------------------------------------
# Download every package of the lockfile once; this layer only changes when the lockfile changes.
# (xlsx comes from cdn.sheetjs.com, integrity-pinned in the lockfile: the build machine needs outbound access there.)
FROM base AS fetch
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN corepack install
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch

# ---------------------------------------------------------------------------------------------------------------------
FROM fetch AS build
COPY . .
# Installs inside Alpine, so the musl binaries of sharp (@img/sharp-linuxmusl-*), @node-rs/argon2 and Prisma's schema
# engine are the ones picked (docs/02 §7 "Images"). The api postinstall runs `prisma generate`.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline
RUN pnpm --filter @innovo/api build
# Production node_modules only (the @innovo/* packages are already bundled into dist by tsdown).
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @innovo/api deploy --legacy --prod /out

# ---------------------------------------------------------------------------------------------------------------------
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runtime
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="innovo-submittals-api" \
      org.opencontainers.image.description="Submittals API, worker and database jobs (one image)" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"
# postgresql16-client: psql for `db-roles` (the go-live role script, ADR-0019). apk upgrade: OS fixes newer than the base.
# npm, npx and corepack are removed: nothing runs them at runtime, and the npm bundled with the base image carries its
# own vulnerable dependencies (image scan).
# OS_PATCHES: the build date from CI, so a cached layer never keeps yesterday's OS packages.
ARG OS_PATCHES=none
RUN echo "OS packages as of ${OS_PATCHES}" \
    && apk upgrade --no-cache \
    && apk add --no-cache openssl tini postgresql16-client \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    && mkdir -p /app/var/storage \
    && chown -R node:node /app/var
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    STORAGE_LOCAL_PATH=/app/var/storage \
    REFERENCE_DATA_DIR=/app/reference \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    APP_VERSION=${APP_VERSION} \
    GIT_SHA=${GIT_SHA}

COPY --from=build --chown=root:root /out/node_modules ./node_modules
COPY --from=build --chown=root:root /out/package.json ./package.json
COPY --from=build --chown=root:root /repo/apps/api/dist ./dist
COPY --from=build --chown=root:root /repo/apps/api/prisma ./prisma
COPY --from=build --chown=root:root /repo/apps/api/prisma.config.ts ./prisma.config.ts
COPY --chown=root:root docs/data/reference ./reference
COPY --chown=root:root docs/ops/db-roles.sql docs/ops/db-reset.sql ./ops/
COPY --chown=root:root scripts/ops/clean-start.sh scripts/ops/empty-storage.mjs ./ops/
COPY --chown=root:root --chmod=0755 docker/api-entrypoint.sh /usr/local/bin/submittals

# Code is owned by root and read-only for the app user; only /app/var (local file storage) is writable.
USER node
EXPOSE 4000
VOLUME ["/app/var/storage"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" || exit 1
ENTRYPOINT ["/sbin/tini", "--", "submittals"]
CMD ["api"]
