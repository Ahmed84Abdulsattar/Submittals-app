# syntax=docker/dockerfile:1.7
#
# Web image: Next.js standalone server, live API mode, release build (ADR-0002, ADR-0018).
# Build from the repo root:   docker build -f apps/web/Dockerfile -t submittals-web .
#
# BUILD time (Next inlines NEXT_PUBLIC_*):
#   NEXT_PUBLIC_API_MODE=live      the production build never uses the mock API
#   INNOVO_RELEASE_BUILD=true      next.config fails the build unless the mode is live and leaves the mock API out
# RUN time (read per request, so one image serves every environment):
#   API_PROXY_TARGET               where the /api/* route handler forwards to: the api app's internal address
#                                  (Azure: http://submittals-api; compose: http://api:4000). Required by the server.
#   WEB_ENFORCE_HTTPS=true         HSTS + CSP upgrade-insecure-requests (Azure and behind Caddy TLS; unset for http://localhost)
# No secret is baked in; the web app holds no server-side secret at all.

# Base images are pinned by digest (security review D3); Dependabot (.github/dependabot.yml) proposes the bumps.

# ---------------------------------------------------------------------------------------------------------------------
FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    CI=true
ENV PATH=$PNPM_HOME:$PATH
RUN apk add --no-cache libc6-compat && corepack enable pnpm
WORKDIR /repo

FROM base AS fetch
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN corepack install
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm fetch

# ---------------------------------------------------------------------------------------------------------------------
FROM fetch AS build
ARG NEXT_PUBLIC_API_MODE=live
ARG INNOVO_RELEASE_BUILD=true
ARG NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=innovogroup.com
ENV NEXT_PUBLIC_API_MODE=${NEXT_PUBLIC_API_MODE} \
    INNOVO_RELEASE_BUILD=${INNOVO_RELEASE_BUILD} \
    NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN=${NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN}
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline
# No source maps and no mock service worker in the release image (security review D2).
RUN pnpm --filter @innovo/web build \
    && find apps/web/.next/static -name '*.map' -delete \
    && rm -f apps/web/public/mockServiceWorker.js

# ---------------------------------------------------------------------------------------------------------------------
FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS runtime
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="innovo-submittals-web" \
      org.opencontainers.image.description="Submittals web app (Next.js standalone)" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"
# npm, npx and corepack are removed: nothing runs them at runtime, and the npm bundled with the base image carries its
# own vulnerable dependencies (image scan).
# OS_PATCHES: the build date from CI, so a cached layer never keeps yesterday's OS packages.
ARG OS_PATCHES=none
RUN echo "OS packages as of ${OS_PATCHES}" \
    && apk add --no-cache tini && apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    API_PROXY_TARGET=http://submittals-api \
    APP_VERSION=${APP_VERSION} \
    GIT_SHA=${GIT_SHA}

# Standalone output of a monorepo keeps the workspace layout: the server is apps/web/server.js. Static assets and
# public/ are not part of the standalone folder and are copied next to it. Owned by root: read-only for the app user,
# except the image-optimiser cache folder.
COPY --from=build --chown=root:root /repo/apps/web/.next/standalone ./
COPY --from=build --chown=root:root /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=root:root /repo/apps/web/public ./apps/web/public
RUN mkdir -p apps/web/.next/cache && chown node:node apps/web/.next/cache

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "apps/web/server.js"]
