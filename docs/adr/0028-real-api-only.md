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

## Amendment A1 (2026-12-21): the screens fetch their data in the browser
**Context.** The App Router allows server components that fetch data while the page renders. The app does not use it:
each route renders one client feature, the `AuthGate` decides in the browser, and every request for data goes from the
browser through `src/shared/api` to the same-origin `/api/*` forwarder (`src/app/api/[...path]`). The root layout reads
two preference cookies (panel width, theme) and the proxy sets a fresh CSP nonce, so every page is rendered per request
anyway. This was never written down as a choice.

**Decision.** Data is fetched in the browser only, through `ApiClient` and TanStack Query. The server side of the web
app renders the shell (layout, fonts, nonce, preference cookies) and forwards `/api/*`; it never calls the API itself.
Why:
- **One client and one place for the rules of a request.** Session cookies (`SameSite=Strict`, `__Host-` in production),
  the CSRF header, the Origin check, the `x-request-id`, Zod validation of every response and the error mapping all live
  in `src/shared/api` (CONTRIBUTING.md 4.6b). A server-side fetch would need a second client that forwards the user's
  cookies and headers, and a second path through the API's Origin and CSRF checks.
- **The same session check everywhere.** The API decides on every request (ADR-0013); the web server holds no session
  state and cannot show a page from a session the API has already ended.
- **Caching and invalidation in one place.** Every screen reads through TanStack Query, so a sync, a correction or a
  month close invalidates one set of query keys; server-rendered data would be a second cache to keep in step.
- **Load.** At most 50 users (D66); the first paint shows the shell and skeletons, then the data, which the browser tests
  and the 360 px checks cover.

**What would change it.** A page that must be readable without JavaScript, a first-paint target the skeletons cannot meet
on the real network, or a public (signed-out) page. Then server fetching comes for that page only, through a server-side
`ApiClient` implementation in `src/shared/api` that forwards the session cookie, never a `fetch` in a component.

**Consequences.** + No second client, no secrets or session logic on the web server. − Every page waits for its API calls
after the first paint; about 150 of the 280 `.tsx` files are client components, by design.
