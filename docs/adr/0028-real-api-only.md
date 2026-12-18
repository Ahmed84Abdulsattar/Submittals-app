# ADR-0028: The web app runs on the real API only

Date: 2026-12-17 · Status: accepted (supersedes ADR-0003; amends ADR-0006 and ADR-0018 §5)

## Context
The web app was built before the backend, on a mock API in the browser (ADR-0003). The mock stayed as a demo mode: a second
implementation of every endpoint (about 12,000 lines) that had to follow each change of the real one. The browser tests ran on
it, so they proved the screens, not the product. The product owner tests with the real app only and asked for the demo to go.

## Decision
1. **The mock API and demo mode are removed**: `src/mocks`, the service worker, the demo accounts, `NEXT_PUBLIC_API_MODE`,
   `ALLOW_DEMO_BUILD` and `INNOVO_RELEASE_BUILD`. There is one kind of build, so nothing can be shipped by mistake.
2. **The browser checks run on the real app** (`pnpm test:e2e`): web, API, worker and PostgreSQL on an empty database that the
   script creates and deletes. One ordered path (first sign-in, both logs imported, the figures of the template's own
   Dashboard, register, export, correction, month closed, what a viewer may see), then every page: no error, no sideways scroll at 360 px, no
   serious WCAG 2.1 AA finding. CI runs it on every push in Chromium; the nightly run adds Firefox and WebKit.
3. **The contract suite** (ADR-0006) runs in the same CI job, with the real API as its only target.
4. Details of a screen are tested where they live: component tests in `apps/web`, rules in `packages/domain`, endpoints in
   `apps/api`.

## Options considered
- **Keep the mock for tests only.** It would still have to follow every endpoint, and tests on it would prove the mock.
- **Port every browser test to the real app.** They rely on prepared demo projects and each starts fresh; on one real database
  they would be slow and depend on each other. The component tests already hold the details.

## Consequences
+ One implementation of every endpoint; a change is made once.
+ A green browser check means the product works, database included.
− Working on a screen needs the API. `pnpm dev` starts everything without Docker or admin rights.
− Fewer browser tests: a new user flow belongs in `e2e/app.spec.ts`.
