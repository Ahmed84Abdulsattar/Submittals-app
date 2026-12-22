# Security testing, penetration test, VA / VAPT, OWASP Top 10, identity

Scope (test plan): security testing, penetration testing, vulnerability assessment, VAPT, OWASP Top 10 validation, SSO and identity testing, and input to the security design review. Decisions: D59, D63, D65. Suite written 25 Nov 2026; completion, runs, vulnerability assessment and report 26 Nov 2026. Code: `cf81b2d` + working tree of 26 Nov.

Scope: the owner's own app, tested on localhost only (authorised testing). The API runs in-process (NestJS + Supertest) on the restricted `innovo_api` login with row-level security (ADR-0019), against real PostgreSQL 16 (embedded, UTF8). The web is the production demo build (`next start`, production CSP; BUILD_ID 26 Nov 11:16). The only external call was the npm registry read for `pnpm audit`.

## 1. How to run
```
pnpm --filter @innovo/api exec vitest run --config vitest.int.config.ts test/security/<file>   # one file at a time
pnpm audit --prod
```
The cases are generated from `packages/contracts/openapi.json` (98 operations, `apps/api/test/security/operations.ts`), so a new endpoint is attacked on the next run. `csp.spec.ts` and `devtools.spec.ts` skip under the main e2e config (dev server, development CSP) and run only with the security config (`SECURITY_E2E=1`).

**Status 21 Dec 2026.** The browser part of this suite (`e2e/security/`: `csp.spec.ts`, `devtools.spec.ts`,
`xss-render.spec.ts`, 9 tests, and its config) was removed with the demo build (ADR-0028, commit 65fc3e8). The seven API
files below still run in the CI job `API integration (PostgreSQL via Testcontainers)`. What is left of the browser checks:
the CSP rules are unit-tested in `apps/web/src/shared/security/security.test.ts`, every page fails `e2e/pages.spec.ts` on a
CSP console line, and the production smoke (`e2e/smoke/`) checks the deployed headers and the nonce per response. Not
covered any more: injected script in rendered pages (XSS render) and the bundle / source-map scan (devtools); both are open
(risk register R-SEC3, to be repeated by the external pen test). The rows of `e2e/security` below are the 26 Nov history.

## 2. Suite inventory (57 tests on 26 Nov; 48 API tests today)
| File | Tests | What it attacks |
|---|---:|---|
| `apps/api/test/security/access-control.int.test.ts` | 8 | Every operation × role × other project. 401 for anonymous, forged and ended sessions; 403 for a missing permission; 404 for another project, a PENDING project or an unknown id; IDOR via another project's object for every role incl. admin; list and filter scoping; import by another project's Project Code (C4); committing another user's upload; privilege escalation and mass assignment |
| `apps/api/test/security/sql-injection.int.test.ts` | 9 | 10 payloads (classic, UNION, boolean, time-based `pg_sleep(3)`, stacked DROP / UPDATE / `SET app.user_role`, dollar quoting, LIKE wildcard) in all 351 attacked string fields (path, query, body), as each of 4 roles: 14,040 requests. Plus a boolean differential (a tautology finds 0 rows), sign-in fields, and F1. Schema, roles, users and the other project are unchanged afterwards |
| `apps/api/test/security/xss.int.test.ts` | 5 | Stored XSS in issues, lessons, comments, project and user names, workbook cells (Material Description, Subcontractor, Remarks) and file names comes back byte for byte as JSON, with `nosniff` and a `default-src 'none'` CSP. The Excel export prefixes formula text with `'` and writes no `<f>` cells; attachments download as files |
| `apps/api/test/security/session.int.test.ts` | 9 | CSRF tokens; foreign Origin (sign-in included); no CORS grant; cookie flags; fixation; logout, password change, reset and disable end sessions; idle expiry and the 12 h absolute limit; weak new passwords refused (D61, 422); lockout after 5 failures without account enumeration (same answers and similar timing); 429 + Retry-After, not reset by a spoofed X-Forwarded-For |
| `apps/api/test/security/uploads.int.test.ts` | 7 | Zip bombs (real ratio, lying header, declared 4 GB part) on 3 routes; disguised and polyglot files; macro workbooks (F3), with a plain .xlsx still READY; oversize (422 TOO_LARGE at the multer limit, 413 for JSON over 1 MB); path traversal, NUL, RTL override and 400-character names; non-ASCII names kept (F4); hostile attachments |
| `apps/api/test/security/misconfig.int.test.ts` | 5 | Production config: no Swagger; hardening headers on every operation and unknown routes; no banner; malformed JSON, arrays, `__proto__` and wrong types answered as problem+json without internals; `__Host-` Secure cookies; health and readiness reveal nothing |
| `apps/api/test/security/database-direct.int.test.ts` | 5 | A login without grants cannot connect. A login with SELECT on everything that sets ADMIN / SYSTEM / MIGRATOR reads 0 rows from every RLS table. On the API login a forged ADMIN sees only its own project and SYSTEM reads 0 rows. 18 escalation attempts are refused (SET ROLE, DDL, a real policy DROP, RLS off, COPY TO PROGRAM, pg_read_file, pg_authid…). PostgreSQL is never published (compose, Bicep) |
| `e2e/security/csp.spec.ts` | 3 | Fresh nonce CSP on every page, no unsafe-inline or unsafe-eval; script, inline handlers and `javascript:` URLs injected into the server HTML (real CSP header) and into the DOM never run; the app cannot be framed |
| `e2e/security/devtools.spec.ts` | 3 | No database address, secret, key, argon2 hash or source map in the bundle, pages, storage or readable cookies (incl. every secret value of `.env`); `.env`, sources and server bundles are not served |
| `e2e/security/xss-render.spec.ts` | 3 | Issue and lesson payloads render as text; nothing runs; URL payloads not reflected |

Related tests by other owners: `apps/api/test/db/rls.int.test.ts` (10), `rls-roles.int.test.ts` (R1–R3, database), `rls-http.int.test.ts`, `rls-runtime.int.test.ts`, `apps/api/src/common/http/hardening.http.test.ts`, `apps/api/src/common/auth/auth.guard.test.ts`, `apps/web/src/shared/security/security.test.ts`, `e2e/passwords.spec.ts`, `docs/testing/design/auth-review.md`.

## 3. Results (26 Nov 2026, laptop, one file at a time)
| Run | Passed / total | Notes |
|---|---:|---|
| access-control.int | 8/8 | 25 s |
| database-direct.int | 5/5 | 12 s |
| misconfig.int | 5/5 | production config |
| session.int | 9/9 | 37 s |
| sql-injection.int | 9/9 | 303 s; 14,040 injected requests with no 5xx, no SQL or driver text, no other-project data and no delay |
| uploads.int | 7/7 | UPLOAD_MAX_MB=2 |
| xss.int | 5/5 | |
| e2e/security (Chromium, 1 worker) | 9/9 | demo build 26 Nov 11:16 on port 3200 |
| **Total** | **57/57** | |
| Static: tsc (api incl. tests, root e2e) and eslint | clean (after a one-line fix in csp.spec.ts) | |
| `pnpm audit --prod` (731 deps) | 0 critical, 0 high, 1 moderate | after the F2 override |

The closing full `test:int` run (26 Nov, all 52 integration files) includes these files: 280 passed, 7 skipped, 0 failed.

The first full run (09:13) had 12 failures in these files: 10 were test defects, fixed in the test files; 1 was app finding F3; 1 was a test-environment problem (the WIN1252 test database, 22P05, since made UTF8 by the database tests). The browser run had 2 test defects (stacked toasts; the inline-script check rewritten to inject into the server HTML). The P2039 errors in that log are the database tests' deliberate fault injection (`test/dbtests/tx-import.int.test.ts`), not an app bug.

## 4. OWASP Top 10 (2021)
| ID | Applicable | Controls | Tests | Result |
|---|---|---|---|---|
| A01 Broken Access Control | Yes | One access rule per route (2 public, 4 session-only, 92 permission-guarded); project scope → 404; object must belong to the project; forced RLS; CSRF token + Origin check | access-control 8, session 2, database-direct 5, rls*.int | Pass |
| A02 Cryptographic Failures | Yes | argon2id (19 MiB, 2 passes); 256-bit session token stored as SHA-256; `__Host-` Secure cookies; HSTS; TLS to PostgreSQL | session, misconfig, database-direct, devtools | Pass |
| A03 Injection | Yes | Bound parameters only (no `$queryRawUnsafe`, `$executeRawUnsafe` or `Prisma.raw` in `apps/api/src`; tagged `$queryRaw` / `$executeRaw` only); strict Zod schemas; React text rendering; nonce CSP; formula text prefixed in exports | sql-injection 9, xss 5, xss-render 3, csp 3 | Pass (F1 fixed) |
| A04 Insecure Design | Yes | Excel is the master, no write-back; zip-bomb pre-scan + bounded parser worker; analysed uploads bound to the uploader; least-privilege DB roles; no e-mail (D62) | uploads, access-control, database-direct | Pass (F3 fixed) |
| A05 Security Misconfiguration | Yes | Validated production config; hardening headers; errors without internals; DB not published; no source maps | misconfig 5, devtools 3, csp 3, hardening.http | Pass |
| A06 Vulnerable Components | Yes | Dependabot; `pnpm audit`; Trivy image scan in CI (fixable HIGH/CRITICAL fails the build); pinned action SHAs and image digests | §5 | Pass (F2 fixed; M1 open, build-time) |
| A07 Authentication Failures | Yes | Local accounts (ADR-0013); D61 password rule; lockout after 5; 100 sign-ins / 15 min per address; no enumeration; fixation-proof; idle 120 min + absolute 12 h; invalidation on logout, password change, reset and disable | session 9, sql-injection (sign-in), misconfig | Pass; no MFA = R9, accepted (D65) |
| A08 Integrity Failures | Yes | Macro workbooks refused; content by magic bytes; `__proto__` refused; formula injection neutralised; pinned CI | uploads, misconfig, xss | Pass (F3 fixed) |
| A09 Logging and Monitoring | Partly (here) | pino logs with request id; failed sign-ins and 429s logged; append-only audit log (RLS); Azure alerts | rls.int; operations evidence | Covered by `docs/testing/operations/report.md` |
| A10 SSRF | Partly | Outbound calls only to fixed Graph / login hosts (config, not input); no route fetches a user-supplied URL; `connect-src 'self'` | white-box review | N/A by design |

## 5. Vulnerability assessment
`pnpm audit --prod`, 26 Nov 2026, 731 dependencies. First run: 1 high, 1 moderate. After the fix: 0 critical, 0 high, 1 moderate.
- **F2 (high, not reachable): fixed.** effect 3.20.0 (GHSA-7589-6fvf-x4pw, ReDoS in Schema.TemplateLiteral), via `apps/api` › prisma 7.10.1 › @prisma/config. Only the migrate CLI parses `prisma.config.ts`, but prisma is a prod dependency copied into the api image, so the CI Trivy gate would have failed. Fixed by a pnpm-workspace.yaml override `effect: ^3.22.1` (now 3.22.5).
- **M1 (moderate, build-time): open.** minimatch 10.2.6 (GHSA-g3hv-75wg-m249) via `packages/config` › typescript-eslint. Not in the runtime images; follow Dependabot.
- **Trivy:** CI builds and scans both images (trivy-action v0.36.0, pinned SHA) for HIGH/CRITICAL with `ignore-unfixed` and `exit-code 1`; Dependabot raises npm and base-image digest updates. Not run locally (no image builds in the shared window). Run on Azure: ACR scanning / Defender for Containers on released tags.

## 6. Findings
| Id | Severity | Finding | Where | Status |
|---|---|---|---|---|
| F1 | Low | `GET /files` with a non-UUID `projectId` / `uploadedBy` answered 500 (admin-only, no SQL text) | `packages/contracts/src/files.ts`; `apps/api/src/modules/importing/infrastructure/prisma-file-catalog.ts` `list()` | Fixed 26 Nov (empty page); verified by sql-injection.int |
| F2 | High, not reachable | effect ReDoS in the api image | §5 | Fixed 26 Nov (override); audit clean of high |
| F3 | Low | Macro workbooks (.xlsm / vbaProject.bin) were imported, against docs/api/contracts-v2-impact.md and risk R11 | `packages/importer/src/zip-scan.ts`, `macros.ts` | Fixed 26 Nov (backend). The first fix also refused every SheetJS-written .xlsx (a macroEnabled `<Default>` for .bin) and was corrected the same morning; uploads.int checks both |
| F4 | Low | Non-ASCII upload file names were stored garbled (multer decodes latin1 by default) | `importing/http/upload-fields.ts`, `attachments.controller.ts`, `project-image.controller.ts` | Fixed 26 Nov (`defParamCharset: 'utf8'`); verified by uploads.int |
| M1 | Moderate, build-time | minimatch ReDoS | §5 | Open |
| R9 | Accepted risk | No second sign-in factor at go-live | D65, risk register R9 | Accepted 25 Nov |

Observations (not findings):
- (O1) `zip-scan.ts` trusts the declared sizes, so a zip with lying headers passes the pre-scan. It is then inflated in the bounded parser worker (heap limit + 120 s timeout, `workbook-thread-pool.ts`); in the test (40 MB inflated) it was refused safely in under 1 s. A streaming cap on actual inflated bytes would close it fully (risk R-SEC7, accepted Low).
- (O2) A `<script>` created by code already running in the page (Playwright evaluate) runs under `'strict-dynamic'`. Reaching that point needs script execution first, and every injection route to it is blocked (parsed `<script>`, inline handlers in HTML and DOM, `javascript:` URLs).
- (O3) A project name sent with a leading apostrophe is stored without it. Harmless.
- (O4) The sign-in rate limit is per API replica (in memory); the per-account lockout in the database is the shared limit.

## 7. Summary by test type
| Test | Applicable | Evidence | Result | Run on Azure |
|---|---|---|---|---|
| Security Testing | Yes | §2–3: 10 files, 57 tests on 26 Nov; 7 API files (48 tests) since the browser files were removed on 17 Dec | Pass 57/57 (26 Nov) | Re-run misconfig and the production smoke against the deployed URL (headers, TLS, ingress) |
| Penetration Testing | Yes, automated grey-box | access-control, sql-injection, xss, session, uploads, database-direct, e2e/security | Pass; F1, F3, F4 found and fixed | An external manual pen test before go-live is recommended |
| Vulnerability Assessment | Yes | §5 | Pass: 0 critical / high; 1 moderate build-time | ACR / Defender for Containers scans |
| VAPT | Yes | §5 + §6 | Pass | As above |
| OWASP Top 10 Validation | Yes | §4 | A01–A08 Pass; A09 operations report; A10 N/A by design | Re-run the A05 checks on Azure |
| SSO & Identity Testing | Partly | session 9, access-control 8, database-direct 5, auth-review.md | Identity Pass; SSO N/A | – |
| Security, design input | Yes | Defence in depth: browser → /api only; one access rule per route + project scope; least-privilege roles + forced RLS (ADR-0019); CSRF + Origin; nonce CSP; hardening headers; validated production config; private DB + TLS; secrets in env / Key Vault; Trivy + Dependabot | Pass | – |

Not applicable:
- **SSO, OAuth 2.0, OIDC, JWT:** local accounts only, created by an admin (ADR-0013). Sessions are opaque server-side tokens, not JWTs, so there is no IdP, token flow or JWT validation to attack. What replaces them is tested in session.int.test.ts.
- **MFA:** not at go-live (D65, accepted risk R9). Compensating controls: D61 passwords, lockout, per-address rate limit, 12 h absolute session, e-mail domain allow-list, admin-only provisioning.
- **E-mail flows** (reset links, verification): none, no SMTP (D62).
