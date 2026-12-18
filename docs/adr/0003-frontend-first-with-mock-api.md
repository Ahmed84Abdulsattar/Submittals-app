# ADR-0003: Frontend first, on a mock API with the backend's contracts
- Status: **Superseded by [ADR-0028](0028-real-api-only.md)** (17 Dec 2026): the mock API and demo mode are removed
- Date: 2026-10-15
- Deciders: Product owner, architect

## Context
The technical department needs to see and try the app (import the monthly Excel, dashboard, edit rows) before we invest
in the NestJS backend and PostgreSQL. The screens built now must keep working unchanged
when the backend arrives, so the frontend may not depend on anything the backend will not provide.

## Options considered
1. **Fake `ApiClient` implementation in TypeScript** (no HTTP). Simplest, but the real network path (serialisation,
   status codes, error handling, response validation) is never exercised until the backend exists.
2. **MSW (Mock Service Worker) in the browser + IndexedDB.** The app makes real `fetch` calls to `/api/...`; a service worker
   answers them with handlers that follow `packages/contracts`. Same HTTP client in mock and live mode. Data survives reloads.
   Browser-only: each user has their own data.
3. **Next.js route handlers (`src/app/api`) as a temporary backend.** Real server, but server state would need storage on the
   web container, blurs "routes are thin", and would be thrown away anyway.
4. **Separate mock server process (json-server or similar).** Another process to run and deploy for demos; no contract checks.

## Decision
Option 2.
- `apps/web/src/shared/api` is the only place that talks to an API (CONTRIBUTING.md 4.6b). It exposes an `ApiClient` interface,
  `createApiClient()`, the TanStack Query provider and typed hooks. Request/response types come only from `@innovo/contracts`,
  and `HttpApiClient` validates every response with the contract's Zod schema, so a drifting mock or backend fails loudly.
- `NEXT_PUBLIC_API_MODE` (build time) picks the client: `mock` (default) = `HttpApiClient('/api')` answered by MSW;
  `live` = a stub that throws `NotImplementedError` until backend phase B1, when it becomes `HttpApiClient(<backend URL>)`.
- `apps/web/src/mocks` holds the MSW handlers and a small `Store` interface backed by IndexedDB (`idb-keyval`). Stored values are
  `unknown` and are validated with the contracts on read, because data written by an older app version may no longer match.
  Only `src/shared/api` imports `src/mocks`, through a dynamic `import()` in mock mode, so mock code is a separate chunk.
- The mock worker is started lazily: `HttpApiClient` awaits `startMockApi()` before its first request instead of blocking the
  first render. The app shell renders (and is server-rendered) immediately; no request can leave before the worker is ready.
- `msw/browser` has no Node build. `next.config.ts` aliases it to a never-called stub for server bundles only
  (`turbopack.resolveAlias`), so server rendering can bundle the same import graph.
- Business rules used by the mock (KPIs, workflow) live in `packages/domain` and will be reused unchanged by the backend
  `reporting`/`submittals` modules. Mock handlers contain no rules of their own.
- Workspace packages (`contracts`, `domain`, `importer`, `ui`) ship as TypeScript source (`exports` -> `src/index.ts`), with no
  build step; Next.js compiles them via `transpilePackages`, Vitest compiles them directly.

## Consequences
+ Switching to the backend is one setting plus implementing the live client; screens and feature hooks do not change.
+ Contract drift is caught at runtime (Zod) and in tests (handler tests parse responses with the contracts).
+ Demos work offline on any machine; no server state to manage.
− Data lives only in one browser: clearing site data deletes it, and two users never see each other's edits. Fine for demos,
  not for real use.
− `public/mockServiceWorker.js` must be regenerated (`pnpm --filter @innovo/web msw:init`) when MSW is upgraded.
− Follow-up for B1: the NestJS build must compile the TypeScript-source workspace packages (e.g. bundling or TS project
  references); decide in a new ADR when the API is scaffolded.

## Amendments
**2026-10-20 — unified templates (docs/05, ADR-0007, ADR-0008).** The mock now receives the unified Shop Drawing and
Material Submittal logs of any project by **manual upload** (SharePoint is reached only by the backend) and records a sync run
per upload for the sync status screen. "Edit rows" in the context is now behind `ALLOW_LOG_EDITS` (default `false`, question
Q9; the mock reads `NEXT_PUBLIC_ALLOW_LOG_EDITS`); app-only comments and attachments stay editable. The business rules
used by the mock are the unified ones in `packages/domain` (ADR-0005 amendment A5). The decision (MSW + IndexedDB, same
contracts, one setting to go live) is unchanged.

**2026-10-20 (later) — Q9 answered.** No rows or revisions are created in the app any more. The only log-data change is a
Technical Manager correction (ADR-0012). `ALLOW_LOG_EDITS` / `NEXT_PUBLIC_ALLOW_LOG_EDITS` is a kill switch with default
`true` (ADR-0009 A2). The mock also accepts legacy log uploads (ADR-0011).
