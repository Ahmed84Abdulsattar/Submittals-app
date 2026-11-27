# ADR-0001: Modular monolith in a TypeScript monorepo
- Status: Accepted (the team owns the stack; IT only provides the server at deployment — see ADR-0002; amended 2026-10-20)
- Date: 2026-10-14
- Deciders: Product owner, architect

## Context
Submittals app for one company, starting with project i-128 (~1,700 submittals, ~1 MB Excel/month), later many projects.
Built by several developers working in parallel → needs strong, machine-checkable boundaries so code doesn't turn into spaghetti.

## Options considered
1. Microservices — strong isolation, but heavy ops and overkill for the load.
2. Single Next.js full-stack app — fastest start, but business logic tends to leak into routes/components.
3. **Modular monolith (NestJS API + Next.js web) in a pnpm/Turborepo monorepo with shared Zod contracts** — one deployable,
   explicit modules, hexagonal layers, contracts let frontend and backend developers work in parallel.

## Decision
Option 3. PostgreSQL + Prisma, pg-boss for background jobs (keeps infra to one database), pluggable file storage (local disk or Azure Blob). Boundaries enforced with
dependency-cruiser + ESLint in CI and in the local checks before a change is merged.

## Consequences
+ Developers can own separate folders → parallel work without conflicts.
+ Any module can be extracted into a service later.
− Slightly more structure/boilerplate than option 2; mitigated by the Phase 2 scaffold and skeletons.

## Amendments
**2026-10-20 — all projects, unified templates.** The scope is now every Innovo project (portfolio + project views), each with
one unified Shop Drawing and one Material Submittal log synced from SharePoint (docs/05, ADR-0007, ADR-0008). The i-128 figures
in the context are history. The decision is unchanged; the sync adds one backend module (`integrations/sharepoint`) and one
external dependency (Microsoft Graph) inside an adapter (ADR-0009).
