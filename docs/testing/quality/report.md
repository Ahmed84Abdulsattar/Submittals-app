# Quality evidence: API testing, compatibility, accessibility, production readiness (test plan)

Scope (test plan): API testing, compatibility testing, accessibility testing, production readiness. QA runs of 25 and 26 Nov 2026. Code: cf81b2d plus the testing fixes and the 26 Nov frontend fixes. Index: docs/testing/README.md.

| Area | Applicable | Result |
|---|---|---|
| API Testing | Yes | Pass. The 162-case contract suite passes on the mock API and on the real API + PostgreSQL (2 skipped by design). API unit and integration suites; OpenAPI 3.1 snapshot-tested. Gaps in §1.5. |
| Compatibility Testing | Yes | Concern, mostly fixed. Chromium, Firefox and Android-360 7/7 each; Chromium and Firefox run nightly on GitHub since 28 Nov (green). WebKit 0-1/7 per project on the old build (input lost before hydration, COMPAT-F1, fixed), 18/21 in run 3, 20/21 in run 4 (30 Nov; the one failure is WebKit noise for a cancelled request, now filtered). WebKit runs nightly from 30 Nov. |
| Accessibility Testing | Yes | Pass. Run 1 found 2 serious axe rules (A11Y-D1, D2) and 1 keyboard finding (A11Y-F1), all fixed by the frontend on 26 Nov; the nightly run on GitHub (fails on any serious or critical violation) is green on 28 and 29 Nov: 0 serious / critical. Keyboard path, focus visible and reduced motion pass; no contrast violations. |
| Production Readiness | Yes | Pass locally; Azure steps pending. cf81b2d gate green; smoke suite, go-live checklist and runbook (rollback, restore, clean start) exist. Azure-only checks are go-live steps 6-18. |

## 0. The suites as they are on 21 Dec 2026
The demo mode and its mock API were removed (ADR-0028, commit 65fc3e8), and with them 48 e2e files, the compatibility
suite (`playwright.compat.config.ts`, `e2e/compat/`) and the accessibility specs of `e2e/a11y/`. Sections 1 to 3 below
keep the November runs as history; the figures in them (162 mock contract cases, 164 / 185 e2e tests, 139 nightly tests,
the CI job `Build + e2e`) describe suites that no longer exist. What runs today:

| Suite | Where | Runs in |
|---|---|---|
| Unit (domain, importer, contracts, API, web, ui) | `**/*.test.ts(x)`; the role x permission table is written out in `packages/contracts/src/role-permissions.test.ts`; the legacy importer is checked in CI on an anonymised extract per registered profile (`packages/importer/src/acceptance/legacy-extract.test.ts`, `docs/data/fixtures/legacy-extract-expected.json`) and a 1,632-row unified log (`volume.test.ts`) | CI `Lint, typecheck, unit, architecture` |
| API integration | `apps/api/test/**/*.int.test.ts`, PostgreSQL 16 in a container (never the embedded fallback in CI), including the real job queue (`test/db/pg-boss-queue.int.test.ts`) and the ALLOW_LOG_EDITS kill switch set in the environment (`test/submittals/log-edits-off.int.test.ts`) | CI `API integration (PostgreSQL via Testcontainers)` |
| API contract | `apps/web/src/shared/api/contract/*-tests.ts` against the real API (Material and Shop Drawing fixtures), ordered, stops at the first failure | CI `Real app in the browser (contract + e2e)`; nightly |
| Browser flows | `e2e/app.spec.ts` (the main path) and `e2e/flows.spec.ts` (revisions, correction conflict, old-format switch, re-close, refused file, issue link, role limits, keyboard-only) on the real app (ADR-0028) | CI, same job |
| Every page + axe | `e2e/pages.spec.ts`: every page opens with its own title and a heading, no error screen, no API 5xx, no script or console error, no sideways scroll, no serious / critical axe finding, light 1440 and dark 360 | CI (Chromium); nightly also Firefox and WebKit |
| Response-time budgets | `apps/api/test/perf/{kpi-digest,register}.budget.int.test.ts` (ADR-0029 / ADR-0030) at 20 projects | nightly `Response-time budgets and API contract` |
| Production smoke | `e2e/smoke/` after a deploy; fails when only some of its settings are given | `deploy-azure.yml` |
| Unit coverage | `pnpm test:coverage`: packages/domain (floors: statements 98, branches 91, functions 98, lines 98 %) and packages/importer (96 / 87 / 98 / 97 %), set just under the 21 Dec measurement | nightly `Unit test coverage (domain rules and importer)` |
| Test lint | `@vitest/eslint-plugin` recommended rules on every test (expect with a message allowed; branching checks allowed) and `eslint-plugin-playwright` recommended rules on `e2e/` (packages/config/eslint) | CI `pnpm lint` |

Not covered any more (risks reopened in `docs/testing/design/risk-register.md`): touch devices (iPhone / iPad) and
WebKit flows (R-QA4), dialogs under axe and the keyboard-only path beyond the flow written back (R-QA3), and the
removed flows until their replacements in `e2e/flows.spec.ts` are green (R-QA6).

## 1. API testing
### 1.1 Suites
| Layer | Suite | Size | Command |
|---|---|---|---|
| Contract (mock) | apps/web/src/shared/api/contract/*-tests.ts (20 files) on the MSW mock API (apps/web/src/mocks/api-contract.test.ts, ADR-0006) | 162 | pnpm --filter @innovo/web test |
| Contract (live) | the same 162 cases against the real NestJS API (api + worker) on a temporary embedded PostgreSQL, migrated and seeded, clock 2026-10-19 (scripts/dev/contract-live.mjs) | 162, 2 skipped by design (ALLOW_LOG_EDITS kill switch: the live API reads it from env; API tests cover it) | pnpm --filter @innovo/web test:contract:live |
| API unit | apps/api/src/**/*.test.ts: domain rules, use cases, problem+json, pagination, guards | 504 (26 Nov) | pnpm --filter @innovo/api test |
| API integration | apps/api/test/**/*.int.test.ts, real PostgreSQL 16 on the restricted runtime login with RLS | 52 files / 287 tests (26 Nov) | pnpm --filter @innovo/api test:int |
| Contracts | packages/contracts/src/*.test.ts (9): schemas, problem codes, domain-compat, OpenAPI snapshot | 59 | pnpm --filter @innovo/contracts test |
| e2e | e2e/*.spec.ts (27 specs), demo build | 164/164 at cf81b2d | pnpm test:e2e |

Integration suites: http/ (identity, lockout, projects, photo, health/ready); submittals/ (register, corrections, collaboration, portfolio export); db/ (schema, migrations, RLS policies/roles/HTTP/runtime, ADR-0019, encoding); security/ (access control, session, SQL injection, XSS, uploads, misconfiguration, direct DB); dbtests/ (integrity, transactions for import, correction vs sync, first-use races, month close, sync-rows, KPI batch); importing/ (import flow, upload guards, As Built, legacy, LEGACY_SWITCH, SharePoint sync with Graph faked); modules/ (reporting KPIs + snapshots, issues, lessons, disciplines, log types); perf/.

### 1.2 OpenAPI
OpenAPI 3.1.0 is generated from the Zod contracts (packages/contracts/src/openapi.ts) and committed as packages/contracts/openapi.json, guarded by a snapshot test: 82 paths, 98 operations, x-permission on each, sessionCookie scheme. Swagger UI runs in dev only; production returns 404 (checked by the smoke suite). Design review: docs/testing/design/api-review.md.

### 1.3 What the contract suite asserts
- Every response is parsed with its contract schema.
- Fixture KPIs: MS sample total 40, approved 25, under review 3, revise/rejected 3, overdue 2, late vs plan 2, approval 62.5%; SD synthetic per sd-synthetic-expected.json.
- L/S/X rules; legacy import per profile.
- Corrections and reconciliation (auto-resolve, CORRECTION_CONFLICT); sync with the LEGACY_SWITCH hold and confirm.
- Month close and re-close; issue status transitions; users and one-time password; project create/delete; files; role-based 401/403/404.

### 1.4 Results
| Suite | Result | When |
|---|---|---|
| Contract mock | 162/162 | cf81b2d gate, 25 Nov |
| Contract live | 162 passed, 2 skipped by design | cf81b2d gate, 25 Nov |
| Contracts | 59/59 | 26 Nov |
| API unit | 504 passed | 26 Nov |
| API integration | 52 files (50 passed, 2 skipped); 287 tests (280 passed, 7 skipped by design, 0 failed); 1,050 s | closing gate, 26 Nov |
| e2e | 164/164 | cf81b2d gate (final run after the 26 Nov fixes: see the closing gate in the commit) |
| Web/UI unit after the 26 Nov a11y fixes | web 785/785, ui 652/652 (frontend) | 26 Nov |

### 1.5 Gaps
| # | Gap | Impact | Recommendation |
|---|---|---|---|
| A1 | OpenAPI declares no 409 and few 422 although the API returns them (api-review P2) | Low | Derive error statuses per endpoint from the domain error map |
| A2 | /api/ready and /healthz are not in openapi.json | Info | Documented in the runbook "Health check" |
| A3 | The live contract run is not a CI job | Medium | CI job (Node + embedded PostgreSQL) |
| A4 | No contract test for LEGACY_UPLOAD_REFUSED | Low | Add to legacy-tests.ts |
| A5 | No schema-based fuzzing from openapi.json | Low | Optional, against UAT |

## 2. Compatibility testing
History (26-30 Nov). This suite was removed on 17 Dec 2026 with the demo mode (ADR-0028); see section 0.

### 2.1 Set-up
`playwright.compat.config.ts` plus `e2e/compat/` (compat-helpers.ts, core.spec.ts), on the demo build (in-browser mock API, clock pinned), served by next start on port 3330 (COMPAT_PORT), 1 worker on this laptop (COMPAT_WORKERS).

| Project | Engine | Viewport | Stands for |
|---|---|---|---|
| compat-chromium | Chromium | 1440x900 | Chrome, Edge (COMPAT_EDGE=1 adds the installed Edge) |
| compat-firefox | Gecko | 1440x900 | Firefox |
| compat-webkit | WebKit | 1440x900 | Safari macOS |
| compat-android-360 | Chromium, touch | 360x800 | Android; smallest supported width |
| compat-iphone-390 | WebKit, touch | 390x844 | iPhone Safari |
| compat-tablet-768 | WebKit, touch | 768x1024 | iPad (side panel is a drawer below 1024) |

The seven tests, each of which also fails on any uncaught page error or a horizontal page scroll:
1. sign-in with the eye button (show/hide, aria-pressed, value kept), landing on the Portfolio with KPIs;
2. register search, Clear filters, Status filter, row drawer, Esc;
3. progress month axis and the 12-month table;
4. issues list and drawer;
5. import of the SD fixture read in the browser, manifest shown, Cancel, Esc;
6. dark mode via the theme button, kept after a reload, dark background, back to light;
7. sign-out, then a protected page asks to sign in again.

Run: `pnpm exec playwright test -c playwright.compat.config.ts --project="compat-*"`

### 2.2 Results
| Project | Run 1, 26 Nov (old build) | Run 2, 26 Nov (build with the sign-in fix) |
|---|---|---|
| compat-chromium | 7/7 | not re-run (unchanged) |
| compat-firefox | 7/7 | not re-run |
| compat-android-360 | 7/7 | not re-run |
| compat-webkit | 0/7 | 5/7 |
| compat-iphone-390 | 1/7 | 6/7 |
| compat-tablet-768 | 0/7 | 6/7 |
| Total | 22/42 | 38/42 (17/21 WebKit) |

Run 2 failures:
- 3 were test-side and are fixed:
  - (a) The _rsc prefetch filter missed because Playwright splits WebKit's message at "http:", so name and message are now matched together.
  - (b) The iPad theme test looked for the side panel at 768; it is a drawer below 1024 (top bar lg:hidden), and the helper now checks for the visible "Open menu" button.
- 1 is COMPAT-F2 (below).

Run 3 (26 Nov, WebKit engines only, after the test-side fixes): 18/21 passed (compat-webkit 6/7, compat-iphone-390 7/7,
compat-tablet-768 5/7). Chromium and Firefox were not re-run because nothing in their path changed.

Run 4 (30 Nov, WebKit engines, current build): 20/21 passed. The one failure (iPad, register test) was an uncaught
"Fetch API cannot load /api/projects due to access control checks": WebKit's report of a same-origin request that
TanStack Query cancelled, which the app already handles as cancelled (COMPAT-F2). It did not come back in 6 repeats.
It is filtered like COMPAT-N1, for same-origin `/api/` requests only (`e2e/compat/compat-helpers.ts`), and WebKit
(desktop, iPhone, iPad) runs nightly on GitHub from 30 Nov (R-QA4).

### 2.3 Findings
| # | Severity | Where | Finding | Status |
|---|---|---|---|---|
| COMPAT-F1 | Low (real defect) | /login and /change-password on WebKit (Safari) | Text typed before React hydration was lost: Email came back empty and [invalid], and Password was cleared after the eye button. A fast typist on a slow Safari loses input. | Fixed 26 Nov by the frontend (features/auth/hooks/use-early-input.ts copies early DOM values into state). Verified: sign-in passes on WebKit, iPhone and iPad (run 2). Closed. |
| COMPAT-F2 | Low | import flow on iPhone/WebKit | Uncaught "Fetch API cannot load /api/projects, /api/projects/<id>/filter-options… due to access control checks" when queries are cancelled by navigation. No visible effect. | Kept as a frontend finding (team decision): the shared API layer treats aborted requests as non-errors (frontend, 26 Nov); verified by the final WebKit rerun. |
| COMPAT-N1 | Info (noise, filtered) | every WebKit project | WebKit raises an uncaught "… ?_rsc=… due to access control checks" when Next.js cancels its own RSC prefetches on navigation. No user effect. Filtered for that exact same-origin ?_rsc= form only (documented in e2e/compat/compat-helpers.ts). | Accepted |

Not covered: real Safari on macOS/iOS and real Android devices. WebKit and Chromium engine emulation in Playwright is the industry proxy, so a short manual pass on a real iPhone and iPad during UAT is recommended (uat-checklist).

## 3. Accessibility testing
History (26-29 Nov). `e2e/a11y/` was removed on 17 Dec 2026; the page scan lives on in `e2e/pages.spec.ts` (see section 0).

### 3.1 Set-up
`e2e/a11y/` runs on Chromium (project a11y) with axe-core 4.x via @axe-core/playwright, tags wcag2a wcag2aa wcag21a wcag21aa. Every scan is saved to test-results/a11y/<variant>/<name>.json (all violations, any impact). A test fails only on serious or critical (target 0). Motion is reduced during scans.

| Spec | What | Variants |
|---|---|---|
| pages.spec.ts | the 14 routes of e2e/routes.ts plus sign-in, change password and 404 (17 pages) | light/dark x 1440/360 (68 tests) |
| dialogs.spec.ts | register drawer, register filters, upload panel, upload manifest, command palette, KPI help popover, month close dialog, new issue, issue drawer, new lesson, new user, account menu; plus the phone menu drawer at 360 | 50 tests |
| keyboard.spec.ts | keyboard-only sign-in, dashboard, register, drawer and back, with a visible focus indicator at every Tab stop (2.1.1, 2.4.3, 2.4.7); drawer focus trap and focus back to the row; skip link (2.4.1); first Tab after sign-in; reduced motion (2.3.3) | 1440 (5 tests) |
| css-text.spec.ts (new) | the CSS-drawn user-menu initials and percent-bar letters render (pseudo-element content), with screenshots in test-results/a11y/css-text/ | light/dark 1440 (2 tests) |

Run: `pnpm exec playwright test -c playwright.compat.config.ts --project=a11y`

### 3.2 Results, run 1 (26 Nov, build before the fixes)
- 123 tests: 73 passed, 50 failed.
- 4 failures were test-side (the account popover is a disclosure, not role=menu) and are fixed.
- 46 were axe serious findings. 114 scans in total.
- Keyboard 5/5: focus visible at every stop, drawer focus trap and return, skip link, reduced motion; A11Y-F1 as expected.
- Critical: 0. Serious: 2 rules.
- Moderate/minor axe: none. Light and dark identical: no colour-contrast violations in either theme.
- All 13 dialogs/drawers were clean when scanned on their own.
- Clean in every variant: sign-in, change password, 404.
- At 360 px, corrections, files, import, issues, projects, subcontractors and users were also clean (the user menu sits in the drawer there).

Run 2, on the build with the fixes: see §3.4.

### 3.3 Findings
| # | Severity | Page | Rule | Finding | Status |
|---|---|---|---|---|---|
| A11Y-D1 | Serious | /submittals, register filters, /subcontractors/<firm> | aria-conditional-attr (WCAG 4.1.2) | Every register row was a `<tr aria-expanded>` in a plain `<table>` (aria-expanded on a row is only valid in a treegrid); 480 nodes. packages/ui/src/components/data-table/body-row.tsx | Fixed 26 Nov (aria-expanded stays only on the revisions button) |
| A11Y-D2 | Serious | every signed-in page at 1440, plus dashboard, project dashboard, register, subcontractor, lessons, progress, rows to review | label-content-name-mismatch (WCAG 2.5.3 Label in Name, A) | aria-labels that do not start with the visible text: user menu "Account: <name>" vs visible "<name> <role>"; dashboard links/tiles "Open <name>"; KPI "Highlight A · B on this page"; Status by group / By discipline bars; revision stack tag and ribbon chips; lessons and progress toggles; rows-to-review Accept/Reject group buttons; 262 nodes | Fixed 26 Nov (names start with the visible text; decorative initials and bar letters drawn by CSS); e2e locators updated |
| A11Y-F1 | Moderate (keyboard, not axe) | /login to Portfolio | WCAG 2.4.3 Focus Order | After sign-in, focus stayed where the Sign in button was, so the first Tab landed on the Log switch, past the skip link and the side panel | Fixed 26 Nov (shared/layout/focus-start.ts); the test now expects the skip link |

Manual checks still recommended (axe covers about 30-40% of WCAG): screen reader pass (NVDA + Chrome, VoiceOver + Safari) on sign-in, register and import; 200% zoom / reflow at 320 CSS px. axe "incomplete" items (about 1.4 per scan, mostly contrast over glass/gradient backgrounds) need a human look.

### 3.4 Results, run 2 (nightly on GitHub, build with the fixes)
The suite runs every night on GitHub (`.github/workflows/nightly.yml`, from 28 Nov) together with the Chromium and
Firefox compatibility tests: 139 tests, all passed on 28 and 29 Nov (runs 46126995423 and 46242082639, commit `6297c1b`).
A test fails on any serious or critical axe violation (`e2e/a11y/axe.ts`), so A11Y-D1, A11Y-D2 and A11Y-F1 are verified
fixed in the browser: 0 serious / critical.

## 4. Production readiness
| Area | Evidence | Result | Run on Azure |
|---|---|---|---|
| Release gate | cf81b2d (25 Nov): lint, typecheck, unit, pnpm arch:check, e2e 164/164, live contract 162/2 skipped; 26 Nov closing gate: test:int 280/287 (7 skipped by design, 0 failed) | Green | - |
| CI/CD | .github/workflows/ci.yml (verify, integration via Testcontainers, demo build + e2e, Docker images + image smoke); release.yml (SemVer v* tags, images with SBOM + provenance, deploy bundle); deploy-azure.yml (OIDC, reviewer approval, migrate job, api, worker, web, health; automatic image rollback on failure after the migration) | In place; never run on GitHub yet (R-QA1) | Step 7 |
| Production smoke | e2e/smoke/production-smoke.spec.ts: 10 read-only tests (liveness + security headers, web health, API docs 404, sign-in as a one-project Viewer, page loads, sign-out), run by deploy-azure.yml when the smoke secrets exist | Ready; skips without credentials | Yes, after step 14b |
| Go-live checklist | docs/ops/go-live-checklist.md steps 0-18, each with owner and pass check (13c / 14c optional, D69) | Complete | Yes |
| Runbook | docs/ops/runbook.md: health check, first deployment, upgrade, rollback, point-in-time restore to a new server, secret rotation (incl. storage key order), SharePoint switch-on + sharepoint-check, clean start, break-glass admin reset, on-prem fallback | Complete | Yes |
| Rollback | redeploy the previous tag (workflow or infra/azure/deploy.sh); migrations forward-only, expand/contract; data damage means restore to a point in time, then the previous tag | Documented; not rehearsed (R-QA2) | Rehearse before users are invited |
| Clean start after UAT | submittals clean-start (scripts/ops/clean-start.sh, docs/ops/db-reset.sql, scripts/ops/empty-storage.mjs): refuses if a non-UAT, non-admin account ever signed in; needs a TTY and the typed site host; recreates the first admin | DB part tested locally; storage emptying only on Azure | Yes |
| Backups/DR | Azure PostgreSQL 30-day PITR, geo-backup on, no HA (D64); Blob GZRS + soft delete + versioning; docs/testing/database/ (database tests): local logical restore drill 0 differences, 11/11 checks | Configured in Bicep | Test restore at step 15 |
| Monitoring | docs/ops/monitoring.md, infra/azure/modules/{monitoring,log-alerts,availability}.bicep; docs/testing/operations/ (operations) | Configured in Bicep | Action-group test at step 16 |
| Config | validated env vars, .env.example (to be added by the owner); the API refuses to start with a missing required variable (exit 78); FIXED_TODAY refused in production | In place | - |

Local vs Azure: everything except the "Yes" rows was run locally (Windows laptop, embedded PostgreSQL, demo and live web builds). The Azure-only checks are go-live steps 6-18, and they are the acceptance of this row.

## 5. Gaps and risks (QA)
| # | Gap | Recommendation |
|---|---|---|
| R-QA1 | CI never ran on GitHub (recorded) | Closed 27 Nov: every job green on GitHub on each push; branch protection when the repository moves to the company organisation |
| R-QA2 | Rollback and the clean-start storage purge not exercised (recorded) | One rehearsal on Azure: deploy v1.0.0, then v1.0.1, then back |
| R-QA3 | Dialogs under axe and the keyboard-only path | Reopened 21 Dec: the suites were removed (ADR-0028); one keyboard flow is back in `e2e/flows.spec.ts` |
| R-QA4 | WebKit-only defects (COMPAT-F1) | Reopened 21 Dec: nightly opens every page in WebKit desktop; no touch devices and no WebKit flows any more |
| R-QA5 | No automated a11y gate | Every page under axe on every push and nightly (`e2e/pages.spec.ts`); dialogs not scanned (R-QA3) |
| R-QA6 | e2e coverage of the user flows | Reopened 21 Dec: 48 e2e files removed on 17 Dec; eight replacements written in `e2e/flows.spec.ts`, open until they pass in CI |
| R-QA7 | No staging: UAT runs on production, then clean start (accepted D58) | Keep the clean-start trace with the go-live records |
| R-QA8 | Real devices not covered (engine emulation only) | Short manual pass on a real iPhone, iPad and Android phone, and a screen-reader + 200 % zoom pass, during UAT |

## 6. Files (21 Dec 2026)
- Config: playwright.config.ts (projects `flow` and `pages-*`), e2e/smoke/playwright.smoke.config.ts
- Browser checks: e2e/app.spec.ts, e2e/flows.spec.ts, e2e/pages.spec.ts, e2e/axe.ts, e2e/helpers.ts, e2e/flow-steps.ts, e2e/workbooks.ts
- Raw axe results: test-results/a11y/<variant>/*.json, kept by CI as the artifact `a11y-results` (14 days) on every run
