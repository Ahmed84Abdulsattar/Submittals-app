# ADR-0002: Portable deployment — on-premise or Azure, decided later
- Status: Accepted (amended 2026-10-20: SharePoint sync, see "Amendments")
- Date: 2026-10-14
- Deciders: Product owner, architect

## Context
The project team builds the app on its own. IT is only involved at deployment, when it will provide
**either an on-premise server or Azure** and give us access to upload the code. We don't know which yet,
so the app must run on both without code changes, and ask IT for as little as possible.

## Decision
1. **Containers everywhere.** Three Docker images: `web` (Next.js standalone), `api`, `worker` (same api image, different command).
   One `docker-compose.prod.yml` runs everything on a single Linux server.
2. **Minimum infrastructure = PostgreSQL only.** Background jobs use **pg-boss** (queue tables in Postgres) instead of Redis.
   Caching is in-process; Redis can be added later behind the same port if load requires it.
3. **Adapters chosen by env vars** (hexagonal ports already exist):
   | Concern | On-premise | Azure |
   |---|---|---|
   | Database | Postgres container (or IT's Postgres) | Azure Database for PostgreSQL – Flexible Server |
   | File storage `STORAGE_DRIVER` | `local` (Docker volume / mounted disk) | `azure-blob` |
   | ~~Login `AUTH_PROVIDER`~~ | local accounts only (ADR-0013, 2026-11-04) | local accounts only |
   | Email `SMTP_*` | company Exchange / relay | Office 365 SMTP / Azure Communication Services |
   | Hosting | Docker on Linux VM + Caddy/Nginx reverse proxy with HTTPS | Azure Container Apps / App Service for Containers (or a Linux VM with the same compose file) |
4. **Delivery that works with any access IT gives us:** images are built and tested in our CI, then either pushed to a registry
   (Azure Container Registry / GitHub Container Registry) or exported with `docker save` into a `.tar` release bundle that can be
   copied to a closed on-prem server. `scripts/deploy.sh` loads images, runs DB migrations, then restarts containers.
5. **Offline-safe:** fonts, icons and chart libraries are bundled; the server needs no outbound internet.
6. Code hosting and CI (GitHub or Azure DevOps) are owned by the project team, not IT.

## Consequences
+ IT's request list is short (see docs/ops/it-handoff.md).
+ Moving from on-prem to Azure later = change env vars + storage migration script, no code changes.
− We maintain two storage and two auth adapters; both are covered by the same contract tests.
− If IT can only offer Windows Server without Docker, fall back to: Node.js installed directly + PM2/NSSM Windows services + PostgreSQL for Windows. Ask IT early which OS they will provide.

## Amendments
**2026-10-20 — SharePoint sync (ADR-0008).** Point 5 ("the server needs no outbound internet") gets one optional exception:
the SharePoint adapter needs outbound HTTPS to Microsoft Graph (`graph.microsoft.com`) and to the Entra ID token endpoint
(`login.microsoftonline.com`). It is switched off by `SHAREPOINT_ENABLED=false`; a closed on-prem server then uses manual upload
of the log files, and nothing else changes. The Graph client lives only in `integrations/sharepoint/infrastructure` (point 3).

| Concern | On-premise | Azure |
|---|---|---|
| Log files `SHAREPOINT_ENABLED`, `SHAREPOINT_AUTH` | `true` + `app` if outbound HTTPS is allowed, else `false` (manual upload) | `true` + `app` |
