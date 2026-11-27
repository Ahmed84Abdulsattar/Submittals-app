# Diagrams

Each diagram has a Mermaid source (`.mmd`) and a rendered `.svg`. After editing a source, regenerate the SVGs with:

```sh
pnpm docs:diagrams            # all diagrams
pnpm docs:diagrams er network # only these
```

## Architecture

| Diagram | Shows |
|---|---|
| [System context](1-system-context.svg) ([source](1-system-context.mmd)) | Users, the platform and the external systems (SharePoint / Microsoft Graph, Azure) |
| [Containers](2-containers.svg) ([source](2-containers.mmd)) | web, api, worker, migrate job, PostgreSQL, file storage and their connections |
| [Backend modules](3-modules.svg) ([source](3-modules.mmd)) | API modules and the allowed dependencies between them (enforced by `pnpm arch:check`) |
| [Layers](4-layers.svg) ([source](4-layers.mmd)) | Dependency direction inside a module and the frontend structure |
| [Application](application.svg) ([source](application.mmd)) | Application architecture end to end |
| [Frontend and mock API](8-frontend-first.svg) ([source](8-frontend-first.mmd)) | How the web app switches between the in-browser mock API and the live API |

## Data

| Diagram | Shows |
|---|---|
| [Entity relationships](er.svg) ([source](er.mmd)) | All tables from `apps/api/prisma/schema.prisma` and their relations |
| [Data model](11-data-model-v2.svg) ([source](11-data-model-v2.mmd)) | Core submittal data model (projects, logs, revisions, reference lists) |
| [Column mapping](12-column-mapping.svg) ([source](12-column-mapping.mmd)) | How unified-template columns map to stored fields |
| [Data flow](data-flow.svg) ([source](data-flow.mmd)) | SharePoint sync, manual and legacy uploads, corrections, KPIs, month close |
| [SharePoint sync](10-sharepoint-sync.svg) ([source](10-sharepoint-sync.mmd)) | Polling, change detection and the sync run |
| [Submittal lifecycle](9-submittal-lifecycle.svg) ([source](9-submittal-lifecycle.mmd)) | Statuses from planned to approved / revise and resubmit |

## Deployment

| Diagram | Shows |
|---|---|
| [Infrastructure](infrastructure.svg) ([source](infrastructure.mmd)) | Azure resources created by `infra/azure/main.bicep` |
| [Network](network.svg) ([source](network.mmd)) | VNet, subnets, private PostgreSQL, storage access and ingress |
| [Deployment and release](deployment.svg) ([source](deployment.mmd)) | CI, release and the deploy-to-Azure workflow |

More context: [docs/architecture/](../architecture/) and [docs/02-architecture.md](../02-architecture.md).
