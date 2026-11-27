# Coding standards and best practices

Review scope (test plan): "Coding Standards & Best Practices — define/review coding standards, architecture guidelines, secure coding,
and development best practices". Owner: architect, 25 Nov 2026. Normative source: `CONTRIBUTING.md` §4–6; this page
maps each rule to the tool that enforces it. "CI" = `.github/workflows/ci.yml` job `verify` (`pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm arch:check`) unless stated.

## 1. Language and tooling
| Standard | Enforcement |
|---|---|
| TypeScript `strict` everywhere | `tsconfig.json` (+ per package), `pnpm typecheck` in CI |
| ESLint `typescript-eslint` strict config, shared in `packages/config/eslint/index.mjs` | `pnpm lint` in CI |
| Prettier formatting | `.prettierrc.json`, `.editorconfig` |
| No `any`; no `@ts-ignore` / `@ts-expect-error` / `@ts-nocheck` | `@typescript-eslint/no-explicit-any`, `ban-ts-comment` (error) |
| `import type` for types | `consistent-type-imports` |
| Files ≤ 300 lines, functions ≤ 40 lines | `max-lines`, `max-lines-per-function` (tests exempt from the function limit only) |
| A disabled lint rule needs an ADR reference in a comment (CONTRIBUTING.md §4.9) | code review (open finding C12 lists overrides without one) |

## 2. Architecture guidelines (CONTRIBUTING.md §4)
| Rule | Enforcement |
|---|---|
| Layers `http → application → domain`, `infrastructure → application/domain`; domain imports nothing | `apps/api/arch-rules.cjs` (`api-domain-is-pure`, `api-application-inward-only`, …) via `pnpm arch:check` |
| Modules only through the other module's `index.ts`; allowed graph in `ALLOWED` | `api-module-public-api-only`, `api-module-graph-*`, `api-module-registered` |
| Web features never import each other; `shared/` never imports features | `features-no-cross-import`, `shared-no-features` (dependency-cruiser) + ESLint `no-restricted-imports` |
| All request / response shapes from `packages/contracts` | code review + contract tests (`packages/contracts/src/contracts.test.ts`, ADR-0006 suite) |
| No business rules in controllers, components or SQL; KPIs and L/S/X only in `packages/domain` | `domain-is-pure`, review; mock and API share `@innovo/domain` |
| Only `src/shared/api` calls `fetch` | ESLint `no-restricted-globals` / `no-restricted-properties` (`fetch`) |
| Project-specific values are data, never constants or `if (projectCode === …)` | `packages/domain/eslint.config.mjs` (rules may not import seed data; settings are parameters, ADR-0005), review (CONTRIBUTING.md §4.7) |
| Vendor SDKs only in infrastructure adapters (ADR-0002) | `api-cloud-sdks-only-in-infrastructure`, `api-graph-only-in-sharepoint-adapter`, `api-prisma-only-in-repositories`, `api-pg-boss-only-in-jobs-adapter`, `api-xlsx-only-in-importer` |
| No circular dependencies; packages never import apps; test helpers not in production code | `no-circular`, `packages-no-apps`, `no-test-code-in-prod`, `api-test-helpers-only-in-tests` |

## 3. Code quality (CONTRIBUTING.md §5)
- Names in the business language of docs/05 (Submittal, Revision, RevisionState, LogType, ConsultantCode, Status …).
- Each use case: Zod-validated input → domain call → repository port → contract type.
- Typed domain errors mapped in one exception filter to RFC 7807; never `throw new Error()` for business cases.
- Migrations only via Prisma migrate, never edit an applied one; backward compatible (expand / contract).
- Tests for every change: domain rules (Vitest unit), each endpoint (Supertest + Testcontainers PostgreSQL), each user flow
  (Playwright e2e). Definition of Done: CONTRIBUTING.md §6.
- UI: WCAG 2.1 AA, works at 360 px, English only (ADR-0004), brand tokens only (Tailwind default palette removed).

## 4. Secure coding
| Practice | Where / how |
|---|---|
| Validate every input at the edge with Zod (params, query, body; unknown query parameters rejected) | `apps/api/src/common/validation`, `docs/api/conventions.md` §3 |
| Parameterised SQL only (Prisma or `Prisma.sql` tagged templates); no string concatenation | review (pre-go-live security review: no unsafe raw SQL); injection tests D59 d (`docs/testing/security/`) |
| Every route declares its access; deny by default | `@Public` / `@Authenticated` / `@RequirePermission`; guard refuses undeclared routes |
| Defence in depth for data access | API permission + project scope + PostgreSQL RLS (ADR-0019) |
| No secrets in code, git, images or logs | `.gitignore`, `.dockerignore`, Container Apps secrets / Key Vault (ADR-0018); pino `redact` for tokens and secrets, e-mails redacted in production (`common/logging/logger.ts`) |
| Config validated before start; production refuses placeholder secrets and insecure cookies | `platform/config/env.schema.ts` (exit 78) |
| Safe file handling | magic-byte type checks, size limits, zip-bomb pre-scan, parsing in a worker thread with time and heap caps, images re-encoded by `sharp` (metadata stripped) |
| Output encoding / headers | React escaping; CSP and security headers on web (`apps/web/src/proxy.ts`) and API (`configure-app.ts`) |
| Passwords | argon2id, D61 rule in `packages/contracts/src/password.ts`, lockout, generated passwords shown once |
| Supply chain | `pnpm install --frozen-lockfile`; Actions and base images pinned by SHA / digest; Trivy image scan fails on fixable High / Critical; SBOM + provenance on release |
| Least privilege at run time | containers run as non-root `node`, code read-only to the app user; DB logins without DDL |

## 5. Development best practices
- File ownership per role (CONTRIBUTING.md §6); contracts first, schema first (architect approval).
- Short-lived branches, Conventional Commits, PR with CI green + review (`scm.md`).
- Decisions recorded as ADRs (`docs/adr/`, template `0000-template.md`); architecture doc and diagrams updated with each
  new module, queue or external dependency.
- Run `pnpm lint && pnpm typecheck && pnpm test` (and `pnpm arch:check`) for the affected packages before a task is done.

## 6. Findings
| # | Severity | Finding | Action |
|---|---|---|---|
| C1 | Low | Lint overrides without an ADR reference remain (open finding C12, the open review findings list). | Add the references in `packages/config/eslint/index.mjs` (devops). |
| C2 | Low | Some duplicated vocabulary across importer, contracts and web (open findings C17, C18). | Consolidate on the contract / domain definitions with a compile-time compat test. |
