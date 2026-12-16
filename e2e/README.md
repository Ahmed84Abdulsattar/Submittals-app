# End-to-end tests (Playwright)

## How to run
- Dev server (default config starts it): `pnpm test:e2e`.
- Against a production build: `pnpm --filter @innovo/web build`, then
  `pnpm exec playwright test -c .turbo/pw-prod.config.ts --grep-invert @screenshots` (serves the build on :3100).
- Screenshots: `SCREENSHOT_STEP=F3 pnpm screenshots` (output folder set in `e2e/screenshots.spec.ts`, tagged `@screenshots`, excluded from `test:e2e`).
- Lint / types: `pnpm lint` (eslint on `e2e/`), `npx tsc --noEmit -p tsconfig.json`.

## Production smoke (D58, after every deploy)
`e2e/smoke/production-smoke.spec.ts` is a short, **read-only** check of a deployed instance (live API, no mock, real
clock). It is excluded from `pnpm test:e2e` and has its own config (no web server is started):

```
SMOKE_BASE_URL=https://submittals.example.com SMOKE_USER_EMAIL=smoke.viewer@innovogroup.com SMOKE_USER_PASSWORD=...   SMOKE_PROJECT_CODE=i128 pnpm exec playwright test -c e2e/smoke/playwright.smoke.config.ts
```

- Without `SMOKE_BASE_URL`, `SMOKE_USER_EMAIL` and `SMOKE_USER_PASSWORD` every test is skipped. `SMOKE_PROJECT_CODE` is
  optional; when set, the smoke user's only project must be that one.
- The smoke user is a read-only **Viewer** who is a member of exactly **one smoke project** (security review I2, least privilege).
  The suite fails when `/api/me` says otherwise (another role, or more than one project), and when the Users entry is
  shown. It has no admin-only steps.
- Checks (presence / "contains", not exact values; target values from the security review): `GET /api/health` (200, `status: ok`,
  `nosniff`, CSP `frame-ancestors 'none'`, `no-store`, `x-request-id`), `GET /api/ready` (200, `status: ok`; 503 when the database or storage is down), web `GET /healthz` (200, `status: ok`), `/api/docs` and
  `/api/docs/openapi.json` answer 404; `/login` answers 200 with `nosniff`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, a CSP with a fresh nonce per response, `frame-ancestors 'none'`, `object-src 'none'`, no
  `unsafe-eval` / `unsafe-inline` in `script-src`, HSTS (sent once) + `upgrade-insecure-requests` on https, no `X-Powered-By`; sign-in as the viewer
  (session cookie HttpOnly, SameSite=Strict; on https Secure and named `__Host-innovo_session`, path `/`; CSRF cookie readable; `/api/me` with
  `nosniff` + `no-store`, role VIEWER, one project); dashboard figures (or "No data yet"), register row count, the smoke
  project's page (code from `/api/projects`) with its facts strip;
  sign out clears the session cookie and `/submittals` returns to `/login`.
- Nothing is created or changed; one sign-in per run (one retry for a cold start: at most two, well below the lockout of 5).
- The smoke user is a dedicated account that has already changed its temporary password. Keep its
  credentials in the GitHub environment secrets of each environment (`SMOKE_*`), never in the repo. Traces, screenshots
  and videos are off, so no password or production data lands in CI artifacts.
- CI: the last, optional step of `.github/workflows/deploy-azure.yml` ("Deploy to Azure", environment `production`). It
  runs only when the environment secret `SMOKE_USER_PASSWORD` is set. `SMOKE_BASE_URL` is the variable `PUBLIC_URL`, and
  `SMOKE_USER_EMAIL` / `SMOKE_PROJECT_CODE` are environment variables. A failed smoke fails the run but does not roll back
  (the health check already passed). Investigate it, and roll back by hand with the runbook if needed, before announcing the
  release. Go-live day acceptance by the Technical Department is `docs/ops/uat-checklist.md`.

## Setup every test shares
- The app runs on the mock API in the page. Each test gets a fresh browser context, so IndexedDB `innovo-mock-api` starts
  with the seeded demo data (projects i128 Tower Residences, i125 Marina Heights, i121 Palm Court, i150 Harbour Gate pending)
  and the four demo accounts. Tests are independent and parallel-safe.
- `helpers.ts` pins the browser clock to the report date **2026-10-19** (the mock reads "today" from it): overdue, late vs plan,
  monthly progress and closed months are stable.
- Logins: admin@ / tm@ / engineer@ / viewer@innovogroup.com (public demo passwords in `helpers.ts`, `loginAs`).
- Workbooks are generated in memory at test time by `packages/importer` fixtures (`workbooks.ts`): Material sample (project
  iXXX), synthetic Shop Drawing log (SYN1), synthetic As Built log (ABS1, sheet "AB Log"), a unified SD file for i121 and an anonymised legacy SD log for i121. No Excel file
  is committed. Expected numbers are read from `docs/data/fixtures/*-expected.json`.
- An admin import of an unknown Project Code creates the project ACTIVE; only admins see it until the admin picks members on the success card (`uploadLog(page, file, { members: ['tm'] })`).
- Logs are viewed one at a time (D40): every report page opens on Shop Drawings (left out of the URL); use `?logType=MS` / `?logType=AB` or `logRadio(page, 'Materials' | 'As Built')`. Seed logs: i128 SD + MS + AB, i125 SD + AB, i121 MS, i150 MS (pending).
- Manual upload is the always-visible "Upload Excel" button on `/import` (a one-step panel: drop a file, read the summary, Import); `uploadLog` / `uploadLegacyLog` drive it.

## Specs
| Spec | Flow |
|---|---|
| `auth.spec.ts` | Login required, wrong password, every role logs in/out, viewer has no admin / Technical Manager actions |
| `users.spec.ts` | Admin: e-mail outside @innovogroup.com refused; valid user gets a one-time password (close-without-copy prompt) and must change it at first login |
| `kpis.spec.ts` | Upload Material sample, approve project, project dashboard on Materials (`?logType=MS`) = ms-sample-expected.json (percentages first + counts; Overdue base 2 of 3, late vs plan 2 of 6), register shows Excel values and status counts; SD synthetic log = sd-synthetic-expected.json; D48: the register's Discipline filter offers canonical codes only (`docs/data/reference/disciplines.csv`) and each narrows to `latestDisciplineCounts` |
| `progress-values.spec.ts` | 12-month progress table (submitted, approved, cumulative approval %) equals `monthlyProgress`; date range filter D5 (Date Submitted, Not Submitted rows on Planned); Overdue tile base |
| `register.spec.ts` | Switch project / log type, Log switch Shop Drawings / Materials / As Built only (default Shop Drawings, no SD / MS tag, Clear filters keeps the log, D40), D45 the checked log carries the one thumb (its width and place, no stray box), filters, revision history, app-only comment |
| `as-built.spec.ts` | As Built upload (D41): summary reads As Built, register on As Built = ab-synthetic-expected.json total, nothing on Shop Drawings; project dashboard on As Built = expected KPIs |
| `corrections.spec.ts` | Only the Technical Manager corrects a field (reason min 10 characters), "Corrected in app" badge and history, conflict review |
| `sync-corrections.spec.ts` | Re-sync reconciliation: Excel now matches the correction, auto-resolved; Excel changed the field, conflict the Technical Manager decides |
| `sync.spec.ts` | Upload result (added, row warnings, skipped rows, new pending project), dry run, legacy upload, first unified SD file held as LEGACY_SWITCH and confirmed by the admin (legacy rows retired), engineer has no legacy upload |
| `legacy-combined.spec.ts` | Legacy SD drawing rows of one Ref. + Rev. are one submittal that lists its drawings; revision history shows the older revision |
| `subcontractors.spec.ts` | D42: directory across all projects, a row opens `/subcontractors/<key>`; the page lists their figures per project and their records across projects, a project row focuses their KPIs, records and progress on it; search, empty state, clear |
| `issues.spec.ts` | Engineer creates and edits an issue, impact log tab, viewer is read-only; D46 company-wide: no Project control, column, field or project name on the page, either sheet or the form |
| `lessons.spec.ts` | Admin creates a draft (no project field, D46), edits, deletes with confirmation, search; no Project filter or tag; viewer read only; engineer submits, admin returns and approves (ADR-0022) |
| `ideas.spec.ts` | Ideas board (ADR-0021): engineer posts, votes, comments; admin accepts with a note and deletes; viewer reads only, at 360 px |
| `projects.spec.ts` | D47 Projects page as cards: list "All projects", one card per project (cover photo or ring tile with the code, status, code, name as the card's only link), 3 per row at 1440, a card opens the project page, engineers have no access |
| `month-close.spec.ts` | Current month "live", admin closes an ended month, re-close needs a reason, non-admins have no close button |
| `v4-craft.spec.ts` | v4 (§14, D36–D38): "How is this counted?" popover on the project dashboard (rule text, Esc, Open these in the register), revision ribbon from the stack tag, drawer Revisions tab, ↑/↓ and [ ] previous / next, upload live scan reaching the manifest (motion on) |
| `v4-round2.spec.ts` | v4 round 2 (D39): Ctrl+K palette jumps to a project, Esc closes it; `g r` opens the register (ignored while typing); Rows to review `j` + `a` then Undo (nothing sent); delete project armed by typing the code (the preview lists no issues / lessons, D46); Progress month axis ("Pick a month") selects the month below, arrow keys move; Lessons read in place, Esc collapses |
| `project-photo.spec.ts` | D43: portfolio mosaic (a tile "Open <name> (<code>)" per active project, brand-ring tile for Palm Court without photo, a tile opens the project); D44 one project picked in the portfolio Project filter = that project's banner alone (h1 = name, one photo, no mosaic), All projects brings the mosaic back; project banner (h1 = name, code badge) above the "Project facts" strip (kpi-total); admin uploads a PNG in Project settings, preview, Remove then Undo keeps it (also after reload); a text file renamed .png is refused with the server sentence; an engineer has no upload control |
| `smoke.spec.ts` | Every route renders without console errors; 360px width: no horizontal page scroll, Projects cards stack one per row (D47) |
| `go-live.spec.ts` | D58: Register export to Excel under All projects (`submittals-all-projects-<log>-<date>.xlsx`, one sheet with a leading Project column, rows = register count, keeps log and search) and for one project (no Project column); branded 404 (HTTP 404 signed in and out, h1 "Page not found", logo, "Go to the dashboard", bare page signed out while a real section still asks to sign in, 360 px) |
| `passwords.spec.ts` | D61: the eye on sign-in and on each change-password field toggles password / text ("Show password" / "Hide password", aria-pressed), sign-in works revealed; D61b: the live checklist (12 characters, letter, digit, special character) follows the typing, a weak password is refused naming the unmet rules ("The password needs: …"), a common password, the e-mail name and the current password are each refused, a strong one is saved and the old one stops working. Demo passwords never hold the e-mail name (`Demo-<first name>-2026!`); temporary passwords are 20 characters |
| `screenshots.spec.ts` | Screenshots of every route (`@screenshots`) |

## Legacy flow (transitional, ADR-0011)
Admin uploads an old-format log for a project with a legacy profile (manual upload only; all revisions are imported; drawing rows
of one Ref. + Rev. are combined into one submittal, counted per submittal). The first unified sync of that project and log type is
held (`LEGACY_SWITCH`, "Needs confirmation"); after the admin confirms, the legacy rows are retired as read-only history.
