# Browser checks (Playwright)

## The real app (`pnpm test:e2e`)
`scripts/dev/e2e-live.mjs` starts the whole product on an empty database that it creates and deletes: PostgreSQL, API,
worker and web (ADR-0028). It needs no Docker and touches neither the development database nor a running app (ports 54330,
4001 and 3100). Extra arguments go to Playwright, e.g. `pnpm test:e2e -g "viewer"`.

| Variable | Effect |
|---|---|
| `E2E_SKIP_BUILD=1` | uses the web build that is already there |
| `E2E_ALL_BROWSERS=1` | opens every page in Firefox and WebKit too (the nightly run) |
| `E2E_WEB_PORT`, `CONTRACT_API_PORT`, `CONTRACT_PG_PORT` | other ports |

| Spec | What it proves |
|---|---|
| `app.spec.ts` | The main path, in order, each step on the data of the one before: sign-in required and a wrong password refused; the first administrator must choose a new password; a Material and a Shop Drawing log uploaded in one step, each creating its project; both dashboards equal the template's own Dashboard, every tile with its base (`docs/data/fixtures`); a figure opens its rows, a row its details, the register exports a workbook with those rows; the Technical Manager corrects a value with a reason; a month is closed; a viewer sees one project and can neither import nor manage |
| `flows.spec.ts` | The flows after the main path, on its data: a placeholder Project Code is refused with the reason; a resubmitted Ref. No. shows its superseded revisions; Excel changes a corrected field and the Technical Manager keeps the correction on the Conflicts page; an issue is linked to a submittal and the link opens it; the first current-template file after an old-format log is held until an administrator confirms it; a closed month is re-closed with a reason and version 1 still opens; an engineer cannot correct and a Technical Manager cannot close a month (page and API); a keyboard-only pass from sign-in to a submittal |
| `pages.spec.ts` | Every page on that data, in the light theme at 1440 px and the dark one at 360 px: it opens on its own heading (not an error screen) without a script error, a console error or a 5xx answer, never scrolls sideways, and axe finds no serious WCAG 2.1 A / AA problem |

- The clock of the API (`FIXED_TODAY`) and of the browser stand on the report date of the fixtures, **2026-10-19**, so overdue,
  late vs plan and the months are stable.
- The logs are generated in memory by the fixtures of `packages/importer`; no Excel file is committed.
- A new step of the main path belongs in `app.spec.ts`, any other user flow in `flows.spec.ts`. The details of a screen belong in its component tests, a rule in `packages/domain`.
- The API contract suite runs the same way: `pnpm --filter @innovo/web test:contract:live` (ADR-0006).

## Production smoke (D58, after every deploy)
`e2e/smoke/production-smoke.spec.ts` is a short, **read-only** check of a deployed instance (real clock). It is excluded from `pnpm test:e2e` and has its own config (no web server is started):

```
SMOKE_BASE_URL=https://submittals.example.com SMOKE_USER_EMAIL=smoke.viewer@innovogroup.com SMOKE_USER_PASSWORD=...   SMOKE_PROJECT_CODE=i128 pnpm exec playwright test -c e2e/smoke/playwright.smoke.config.ts
```

- Without `SMOKE_BASE_URL`, `SMOKE_USER_EMAIL` and `SMOKE_USER_PASSWORD` every test is skipped; with only some of them the
  run fails at once (a smoke step with half its settings never reports green). `SMOKE_PROJECT_CODE` is optional; when set,
  the smoke user's only project must be that one.
- The smoke user is a read-only **Viewer** who is a member of exactly **one smoke project** (least privilege).
  The suite fails when `/api/me` says otherwise (another role, or more than one project), and when the Users entry is
  shown. It has no admin-only steps.
- Checks (presence / "contains", not exact values): `GET /api/health` (200, `status: ok`,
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
