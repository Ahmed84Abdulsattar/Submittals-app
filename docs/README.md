# Documentation

## Start here
| Document | What it is |
|---|---|
| [../README.md](../README.md) | what the platform is, quick start, scripts, testing |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | engineering guidelines: architecture rules, code quality, workflow |
| [05-unified-template-brief.md](05-unified-template-brief.md) | **source of truth** for the unified templates, consultant codes, statuses and KPI rules |
| [architecture/overview.md](architecture/overview.md) | system context, containers, modules, layers, frontend |

## Architecture
| Document | What it is |
|---|---|
| [architecture/overview.md](architecture/overview.md) | system context, containers, shared packages, backend modules and allowed dependencies, layer rules, frontend structure |
| [architecture/data-model.md](architecture/data-model.md) | ER diagrams from the Prisma schema, views and read models, row-level security, locks |
| [architecture/data-flow.md](architecture/data-flow.md) | Excel import pipeline, SharePoint sync, corrections, month-end close, submittal lifecycle, sign-in |
| [architecture/security.md](architecture/security.md) | accounts, sessions, passwords, permissions, RLS, headers, uploads, rate limits and capacity guards |
| [architecture/deployment.md](architecture/deployment.md) | Azure infrastructure and network, CI/CD, environments, backup and disaster recovery, monitoring |
| [02-architecture.md](02-architecture.md) | detailed architecture reference: module table, runtime, jobs, domain package, environment variables |
| [testing/design/](testing/design/) | design reviews: HLD, LLD, API, database, authentication, SCM, coding standards, governance, migration and deployment |
| [testing/design/risk-register.md](testing/design/risk-register.md) | technical risk register |
| [adr/](adr/) | architecture decision records (template `0000-template.md`) |
| [diagrams/](diagrams/) | Mermaid sources of the diagrams |

## Business rules and data
| Document | What it is |
|---|---|
| [05-unified-template-brief.md](05-unified-template-brief.md) | unified SD / MS templates (As Built uses the SD template), codes, KPI definitions, product decisions |
| [01-domain-brief.md](01-domain-brief.md) | history: analysis of the original single-project log (superseded by 05 where they differ) |
| [data/unified-template-spec.md](data/unified-template-spec.md) | column dictionary of both templates |
| [data/import-mapping.md](data/import-mapping.md) | unified mapping profile: header cells, columns, aliases, validation |
| [data/legacy-logs.md](data/legacy-logs.md), [data/legacy-import-mapping.md](data/legacy-import-mapping.md) | old-format project logs and their legacy mapping profiles |
| [data/import-mapping-i128-sep-log.md](data/import-mapping-i128-sep-log.md) | history: mapping of the original i128 log |
| [data/database.md](data/database.md) | PostgreSQL design notes, indexes, reporting SQL, seed, tests, backup and restore, roles |
| [data/fixtures/](data/fixtures/) | expected KPI values of the sample files (acceptance tests) |
| [data/reference/](data/reference/) | default code lists of the unified template |

## API
| Document | What it is |
|---|---|
| [api/conventions.md](api/conventions.md) | REST conventions: paths, errors (problem+json), pagination, permissions, versioning |
| [api/contracts-v2-impact.md](api/contracts-v2-impact.md) | contract design for the unified templates |
| `packages/contracts/openapi.json` | generated OpenAPI 3.1 document (Swagger UI at `/api/docs` in development) |

## Design and product
| Document | What it is |
|---|---|
| [branding/brand-notes.md](branding/brand-notes.md) | Innovo brand rules for the web (colours, fonts, logo use) |
| [design/design-system.md](design/design-system.md), [design/tokens.md](design/tokens.md), [design/components.md](design/components.md) | design system, tokens, components |
| [design/screens.md](design/screens.md), [design/v2-direction.md](design/v2-direction.md) | screen list and the visual direction |
| [design/motion.md](design/motion.md), [design/glass.md](design/glass.md), [design/affordance.md](design/affordance.md) | motion, surfaces, interaction affordances |
| [product/import-area.md](product/import-area.md) | Import page layout |

## Operations
| Document | What it is |
|---|---|
| [ops/runbook.md](ops/runbook.md) | health check, deployment, upgrade, rollback, restore, secret rotation, SharePoint, clean start, break-glass |
| [ops/go-live-checklist.md](ops/go-live-checklist.md) | ordered go-live steps with owner and check |
| [ops/monitoring.md](ops/monitoring.md) | logs, alerts, workbook, KQL queries, audit lookups |
| [ops/it-handoff.md](ops/it-handoff.md) | what IT provides (Azure or on-prem) |
| [ops/uat-checklist.md](ops/uat-checklist.md) | user acceptance test |
| [ops/db-roles.sql](ops/db-roles.sql), [ops/db-reset.sql](ops/db-reset.sql) | database role script, clean-start reset |
| [../infra/azure/README.md](../infra/azure/README.md) | Bicep templates and design choices |

## Testing
| Document | What it is |
|---|---|
| [testing/README.md](testing/README.md) | index of the test reports |
| [testing/performance/report.md](testing/performance/report.md), [testing/security/report.md](testing/security/report.md), [testing/database/report.md](testing/database/report.md), [testing/quality/report.md](testing/quality/report.md), [testing/operations/report.md](testing/operations/report.md) | results and findings |
| [../e2e/README.md](../e2e/README.md), [../scripts/perf/README.md](../scripts/perf/README.md) | end-to-end suites, performance harness |

## Conventions
- Requirement references such as D41 or Q8 are IDs from the product backlog; ADR numbers refer to `docs/adr/`.
- Diagrams are Mermaid blocks or `.mmd` files; GitHub renders them. Edit the source, never a rendered image.
