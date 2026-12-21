# Security architecture

Defence in depth from the browser to the database. Decisions: ADR-0013 (admin-managed local accounts, amendment A1:
password rule and no e-mail), ADR-0018 (Azure network and secrets), ADR-0019 (database least privilege and row-level
security). Test evidence: [docs/testing/security/report.md](../testing/security/report.md).

```mermaid
flowchart LR
  B["Browser"] -->|"HTTPS, TLS 1.2+<br/>one origin"| ING["Ingress<br/>optional IP allow-list"]
  ING --> WEB["web<br/>nonce CSP, security headers,<br/>/api/* forwarder"]
  WEB -->|"internal only"| G["api: auth guard<br/>session, CSRF + Origin,<br/>permission, project scope"]
  G --> UC["use case<br/>Zod-validated input"]
  UC --> DB[("PostgreSQL<br/>least-privilege login,<br/>FORCE row-level security")]
  G -.->|"rate limits,<br/>capacity guards"| G
```

## 1. Accounts and authentication
- **Local accounts only, no SSO** (ADR-0013). An admin (`users:manage`) creates each user with an e-mail on
  `ALLOWED_EMAIL_DOMAIN` (default `innovogroup.com`). The server generates a 20-character random password, shown
  **once**; the user must change it at first sign-in (`mustChangePassword`). There is no self sign-up, no self-service
  reset and no e-mail of any kind; a forgotten password is reset by an admin.
- **Disable, not delete:** a disabled user is signed out at once and sees no rows in the database.
- **First admin** is created from an interactive terminal (`submittals admin-create` in the api image, or `pnpm db:seed`
  locally: both run `createFirstAdmin` of the one database CLI); the password is printed once and never written to
  central logs. `admin-reset` is the break-glass path.
- **No multi-factor authentication at go-live** (requirement D65, accepted risk). Compensating controls: strong
  passwords, lockout, per-address rate limit, absolute session lifetime, domain allow-list, admin-only provisioning. A
  TOTP step (admins first) or OpenID Connect against Entra ID can be added in `identity/infrastructure` without changing
  sessions, permissions or row-level security.

## 2. Sessions
| Control | Value |
|---|---|
| Token | 256-bit random value in a cookie; only its SHA-256 is stored (`sessions.token_hash`) |
| Cookie | `__Host-innovo_session`: httpOnly, Secure, SameSite=Strict, Path=/ (production) |
| CSRF | double submit: header `x-csrf-token` must equal the `__Host-innovo_csrf` cookie (an HMAC of the session); plus the `Origin` header must be in `ALLOWED_ORIGINS` (or the own host) on every write, sign-in included |
| Idle timeout | sliding, `SESSION_IDLE_MINUTES` (default 120) |
| Absolute timeout | `SESSION_ABSOLUTE_HOURS` (default 12, max 168) from sign-in, whatever the activity |
| Revocation | logout, password change, admin reset, role or status change end the user's sessions |
| Fixation | a new token is issued at every sign-in |
| Secret rotation | a new `SESSION_SECRET` signs everyone out (runbook "Rotate secrets") |

Sessions are server-side rather than JWTs, so revocation is immediate and no token can be replayed after logout.

## 3. Passwords
- One rule in `packages/contracts/src/password.ts`, used by the API and the web checklist: 12–200
  characters, at least one letter, one digit and one special character, not a common password, not containing the
  e-mail name, different from the current one. A failure answers 422 `PASSWORD_TOO_WEAK` with `failedRules`.
- Hash: **argon2id**, 19 MiB, 2 passes, 1 lane (OWASP minimum profile). Unknown e-mails are verified against a dummy
  hash, so timing does not reveal whether an account exists.
- **Lockout:** 5 failures in a row lock the account for 15 minutes (423 `ACCOUNT_LOCKED`), with the same answer for
  unknown accounts.

## 4. Authorisation
Every route declares exactly one access level (`@Public`, `@Authenticated` or `@RequirePermission`); a route without
one is refused. The committed OpenAPI document records it per operation as `x-permission` (98 operations: 2 public, 4
session-only, 92 permission-guarded). Permissions per role come from `ROLE_PERMISSIONS` in
`packages/contracts/src/reference.ts`.

| Permission | Admin | Technical Manager | Engineer | Viewer |
|---|:-:|:-:|:-:|:-:|
| `projects:read`, `kpis:read`, `submittals:read`, `sync:read`, `mapping:read`, `snapshot:read`, `comments:read`, `attachments:read`, `issues:read` | ✓ | ✓ | ✓ | ✓ |
| `comments:write`, `attachments:write`, `issues:write`, `sync:run` (upload, analyse, commit a log) | ✓ | ✓ | ✓ | – |
| `submittal:correct` (field corrections, conflict decisions; ADR-0012) | – | ✓ | – | – |
| `projects:approve`, `projects:create`, `projects:delete`, `projects:image` | ✓ | – | – | – |
| `users:manage` (create, reset, disable, role; SharePoint administration) | ✓ | – | – | – |
| `sync:manage` (holds, files, undo, rows to review) | ✓ | – | – | – |
| `legacy:import`, `legacy:switch` (ADR-0011) | ✓ | – | – | – |
| `snapshot:close`, `snapshot:reclose` (ADR-0010) | ✓ | – | – | – |
| `lessons:write` (write, submit, propose a change; ADR-0022) | ✓ | ✓ | ✓ | – |
| `lessons:approve` (approve or return) | ✓ | – | – | – |
| `subcontractors:merge` (merge two subcontractor names, undo; ADR-0015 A2) | ✓ | – | – | – |

- The admin deliberately does **not** hold `submittal:correct`: only the Technical Manager corrects log data.
- **Project scope:** a route with `{projectId}` answers **404** unless the caller is an admin or a member of that ACTIVE
  project, so existence is never revealed. Objects addressed by id must belong to the project in the path.
- The UI hides controls based on `GET /me` `permissions`, but every decision is made by the API and again by PostgreSQL.
- `ALLOW_LOG_EDITS=false` refuses every correction write with 403 `LOG_EDITS_DISABLED` (deployment kill switch).

## 5. Row-level security
PostgreSQL itself returns only the rows of the signed-in user's projects (ADR-0019), so a forgotten `WHERE project_id`
or an IDOR returns nothing instead of another project's data:
- the api and worker connect with logins that have DML only (no DDL, TRUNCATE or audit-log changes) and no BYPASSRLS;
- every transaction carries the actor (`app.user_id`, `app.user_role`), honoured only for the application's own logins;
- admin rights are read from a trigger-maintained copy of `users`, never from a client setting;
- SYSTEM is available to the worker and the migrator only; no context means no rows.

Roles, helper functions, policies and tests: [data-model.md §6](data-model.md#6-row-level-security). Residual risks
(accepted, ADR-0019 A1): SQL injected through the api connection could call `set_config` itself (mitigated by
parameterised SQL only; an HMAC-signed context is designed as a follow-up), and `users.password_hash` is readable by
signed-in database contexts (follow-up: a separate credentials table).

## 6. Browser and HTTP hardening
| Layer | Controls |
|---|---|
| web pages | CSP per response with a fresh 128-bit nonce: `default-src 'self'`, `script-src 'self' 'nonce-…' 'strict-dynamic'` (no `unsafe-eval`, no `unsafe-inline` scripts), `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests` on HTTPS; HSTS on HTTPS; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy`; COOP / CORP same-origin; `nosniff`; no `X-Powered-By`; no public source maps |
| API responses | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CORP / COOP same-origin, `Permissions-Policy`, CSP `default-src 'none'`, `Cache-Control: no-store`, HSTS when cookies are Secure; every response carries `x-request-id` |
| CORS | none: the browser reaches the API only through the web's same-origin `/api/*` forwarder; the api has internal ingress only |
| Errors | RFC 7807 problem+json with a stable `code`; no stack, SQL or driver text; 500s are logged with the request id |
| Input | Zod pipes on params, query and body; strict objects; unknown query parameters rejected with 400; JSON bodies ≤ 1 MB |
| Output | React text rendering; Excel exports write every text as a string cell, never a formula, so formula-like text (`=`, `+`, `-`, `@`) opens as text unchanged (since 18 Dec 2026 without the old leading `'`; `packages/importer/src/security.test.ts` reads the file back and checks it); attachments download as files |
| Logs | pino JSON; tokens, cookies, secrets and (in production) e-mail addresses redacted; no request bodies or query strings |
| Swagger UI | `/api/docs` from the bundled `swagger-ui-dist`; disabled in production (`API_DOCS_ENABLED=false`) |
| Configuration | validated at start; production refuses placeholder secrets, insecure cookies and `FIXED_TODAY` |

## 7. Uploads
| Upload | Limit | Checks |
|---|---|---|
| Excel logs (`/imports/analyse`, legacy files) | `UPLOAD_MAX_MB` (default 50) per request; the importer refuses workbooks over 15 MB or 200 MB unpacked | type by magic bytes (xlsx only); **macro workbooks refused** (`vbaProject.bin`); zip-bomb pre-scan of the declared sizes; parsing in a worker thread with a 120 s timeout and a heap cap (422 `IMPORT_FILE_INVALID`); analysed uploads are bound to the uploader |
| Attachments | `MAX_ATTACHMENT_BYTES` (contracts) | content type allow-list by magic bytes; stored behind `StoragePort` under a generated key; downloaded as attachments |
| Project photos | ≤ 5 MB, ≤ 50 megapixels | JPEG / PNG / WebP by magic bytes only; decoded and re-encoded by `sharp` to new WebP renditions without metadata (decompression-bomb guard) |

File names are decoded as UTF-8, normalised and length-limited; path separators, NUL and control characters are
neutralised. On Azure, Defender for Storage malware scanning can be enabled (`enableMalwareScanning`); the app does not
act on its verdicts yet.

## 8. Rate limits and capacity guards
| Guard | Where | Behaviour |
|---|---|---|
| Sign-in and password change per client address | `common/auth/login-rate-limit.ts` | `LOGIN_RATE_LIMIT_PER_IP` (default 100) password checks per 15 minutes per address, then 429 + `Retry-After`; not reset by a forged `X-Forwarded-For`. In memory per api replica; the account lockout in PostgreSQL is the shared limit |
| Password hashing queue | identity | at most 4 argon2 verifications run at once per process, 50 wait, then 429 |
| Workbook readers | importing | a bounded worker-thread pool; when all readers are busy, 429 + `Retry-After` |
| Heavy portfolio reads (`GET /portfolio/kpis`, `/portfolio/submittals`, `/portfolio/subcontractors`) | `common/http/heavy-route.ts` (`@HeavyRoute()`) | at most `PORTFOLIO_MAX_CONCURRENT` (default 2) run per process and `PORTFOLIO_MAX_QUEUED` (default 4) wait up to `PORTFOLIO_QUEUE_WAIT_MS` (default 5,000 ms); the rest answer **503 `SERVICE_BUSY`** with `Retry-After: 5` at once. |
| Excel exports (`GET /projects/{id}/exports/submittals`, `/exports/corrections`; one project by whole months, there is no portfolio export, ADR-0031) | `common/http/heavy-route.ts` (`@ExcelExportRoute()`) | the styled workbook is built in memory: at most `PORTFOLIO_EXPORT_MAX_CONCURRENT` (default 1) run per process and 2 wait up to `PORTFOLIO_QUEUE_WAIT_MS`; the rest answer **503 `SERVICE_BUSY`** with `Retry-After`. The export gate only, not the portfolio gate |
| Database pool | Prisma pg adapter | `DATABASE_POOL_MAX` (default 20) connections per process; a request that waits longer than `DATABASE_POOL_WAIT_MS` (default 5,000) for a connection answers **503 `SERVICE_BUSY`** with `Retry-After` instead of hanging or failing with 500 |
| Graceful drain | api | on SIGTERM `/api/ready` answers 503 while in-flight requests finish |
| Connection limits | PostgreSQL roles | `innovo_api` 120, `innovo_worker` 40, `innovo_migrator` 5 (sized for 2 api replicas during a rollout overlap) |

The web app shows 503 `SERVICE_BUSY` as "The server is busy. Try again in a moment." rather than as an outage. The client address
comes from `TRUST_PROXY` (the Container Apps subnet plus loopback), so forged `X-Forwarded-For` prefixes are never used.

## 9. Secrets and infrastructure
- No secret in git, images or GitHub: Azure deploys use an OIDC federated credential; runtime secrets are Container
  Apps secrets filled from `@secure()` Bicep parameters, optionally an RBAC Key Vault.
- PostgreSQL has private access only (VNet integration, public network access disabled, TLS required); the storage
  account accepts the apps subnet only and no anonymous access.
- Images run as the non-root `node` user with read-only code; base images and CI actions are pinned by digest / SHA;
  CI scans both images with Trivy (fixable High / Critical fail the build) and audits production dependencies.
- Details: [deployment.md](deployment.md), [infra/azure/README.md](../../infra/azure/README.md).
