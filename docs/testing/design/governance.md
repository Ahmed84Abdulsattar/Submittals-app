# Architecture governance

Review scope (test plan): "Architecture Governance — conduct architecture reviews, design walkthroughs, technical approvals, and
enforce enterprise standards". Owner: architect, 25 Nov 2026.

## 1. Decision records
- **ADRs** in `docs/adr/` (template `0000-template.md`: context, options with trade-offs, decision, consequences). An accepted
  ADR is never contradicted: a change is a new ADR or a dated amendment (CONTRIBUTING.md §1). 19 ADRs, all Accepted:

| ADR | Decision | Date |
|---|---|---|
| 0001 | Modular monolith in a TypeScript monorepo | 2026-10-14 |
| 0002 | Portable deployment (on-prem or Azure), vendor SDKs only in adapters | 2026-10-14 |
| 0003 | Frontend first on a mock API with the backend's contracts (superseded by 0028) | 2026-10-15 |
| 0004 | English-only UI | 2026-10-15 |
| 0005 | Shared domain package for KPI and status rules | 2026-10-15 |
| 0006 | One API contract test suite (the live API only since ADR-0028) | 2026-10-15 |
| 0007 | Import contract for the unified templates (mapping profiles, upsert key) | 2026-10-20 |
| 0008 | SharePoint sync (Graph, delta, holds A1, legacy switch A3) | 2026-10-20 |
| 0009 | Module boundaries for the sync and the log-edit flag | 2026-10-20 |
| 0010 | Frozen month-end snapshots (manual admin close) | 2026-10-20 |
| 0011 | Transitional legacy importer | 2026-10-20 |
| 0012 | Technical Manager corrections as audited overrides (A1 2026-11-26: corrections serialise with the sync of their log) | 2026-10-20 |
| 0013 | Admin-managed local accounts, no SSO (A1: no e-mail, strong passwords) | 2026-11-04 |
| 0014 | Backend runtime foundation (one build for api + worker, kernel, events, jobs, boundaries) | 2026-11-17 |
| 0015 | As Built log type, one log type per view, subcontractor identity | 2026-11-20 |
| 0016 | Project photos | 2026-11-23 |
| 0017 | Canonical disciplines, company-wide issues and lessons | 2026-11-23 |
| 0018 | Azure deployment and GitHub release pipeline | 2026-11-25 |
| 0019 | Database least privilege and row-level security (A1 hardening) | 2026-11-25 |
| 0020 | Version-stamped cache of computed log views (D68; A1 2026-12-17: figures kept per log) | 2026-11-26 |
| 0021 | Ideas board (removed on 2026-12-16) | 2026-12-15 |
| 0022 | Management review of lessons learned | 2026-12-15 |
| 0023 | Packages (Location 1) and issues per impact category | 2026-12-15 |
| 0024 | History of a submittal: who had it, and what each file changed | 2026-12-15 |
| 0025 | The month-end report as a branded PDF | 2026-12-15 |
| 0026 | Navigation grouped by task, and the project in view kept between pages | 2026-12-15 |
| 0027 | The app checks its figures against the Excel's own Dashboard | 2026-12-17 |
| 0028 | The web app runs on the real API only | 2026-12-17 |

- **Product-owner decisions** D1–D70 and the Technical Department answers Q1–Q11 are logged with dates in
  the requirements backlog and the Technical Department answers; `docs/05-unified-template-brief.md` is the business source of truth.

## 2. Roles and approvals
| Change | Who decides / approves | Mechanism |
|---|---|---|
| Business rules, scope, UI decisions | Product owner (decisions D*, Technical Department answers Q*) | the requirements backlog |
| Architecture, module boundaries, ADRs | Architect; project management signs off | ADR in `docs/adr/`, `docs/02-architecture.md` |
| API contracts (`packages/contracts`) | API engineer edits, **architect approves** before implementation | CONTRIBUTING.md §6; CODEOWNERS (`scm.md` §6) |
| Database schema / migrations (`apps/api/prisma`) | database engineer edits, **architect approves** | CONTRIBUTING.md §6; CODEOWNERS |
| Security-relevant changes | security reviewer (read-only) reviews; findings tracked to closure | pre-go-live security reviews (R1–R6, I1–I4, M1–M3 cited in ADR-0018/0019 and code), the open review findings list |
| Production deployment | reviewer approval in GitHub environment `production` | `deploy-azure.yml` (environment protection) |
| Go-live, UAT sign-off | Technical Manager + product owner | `docs/ops/go-live-checklist.md` step 14, `docs/ops/uat-checklist.md` sign-off block |

## 3. Review gates (CONTRIBUTING.md §6)
| Gate | Criterion |
|---|---|
| 1 Scope + architecture | PRD, architecture and ADRs signed off |
| 2 Foundation | `pnpm lint typecheck test arch:check` green on `main` |
| 3 Per slice | PR review + demo |
| 4 Verify | parallel code / security / QA reviews; no high findings open |
| 5 Release | UAT sign-off |

Per PR (automated): all CI jobs (`scm.md` §7). Per release: CI again, image smoke test, Trivy scan, SBOM / provenance.

## 4. Architecture reviews and walkthroughs held
| Review | Evidence |
|---|---|
| F3 / F4 reviews of the unified frontend (code, security, QA), 2026-11-16 | the open review findings list |
| UI / UX audits (D53, D54) | internal audit notes (not published) |
| Performance rounds (D52, D55) | internal performance notes (not published); current figures in `docs/testing/performance/report.md` |
| Security review before go-live (D58, D59): R1–R6 (RLS hardening), I1 (client IP), I4 (key rotation), M1 (absolute session), M3 (attachment types) | ADR-0019 A1, ADR-0018, `docs/ops/runbook.md` |
| This test and review round (D60) | `docs/testing/` |

## 5. Enforcing standards
Standards are enforced by tools where possible and by review otherwise (`coding-standards.md`): dependency-cruiser +
`apps/api/arch-rules.cjs` (module graph, layers, vendor SDK confinement), ESLint (size limits, no `any`, fetch ban, feature
isolation), TypeScript strict, schema test for RLS on every table, Trivy, pinned actions / images, file ownership per role.

## 6. Findings
| # | Severity | Finding | Action |
|---|---|---|---|
| G1 | Medium | Approvals by role are documented but not yet enforced by GitHub (no remote yet). | `.github/CODEOWNERS` added 26 Nov (operations); enforcement starts when `scm.md` §7 is applied at repository creation. |
| G2 | Low | the open review findings list is not refreshed after the D58/D59 hardening (several items closed in code). | Re-triage it at the next gate; keep it as the single list of open review findings. |
| G3 | Low — **closed 26 Nov** | Documentation drift: docs/02 §7 (OpenTelemetry) and slice S9 (notifications) — **fixed by the project management 25 Nov**; docs/02 §6 step 1 (three watched folders) and `UPLOAD_MAX_MB` fixed 26 Nov (`hld.md` H3). | Closed. |
