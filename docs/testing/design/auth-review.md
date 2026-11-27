# Authentication and authorisation review (incl. SSO)

Review scope (test plan): "Authentication & Authorization — review auth design: RBAC, OAuth 2.0, OpenID Connect, JWT, and enterprise
security policies" and "SSO Integration — review SSO design, identity provider integration, token flow, session management,
and user provisioning". Reviewer: architect, 25 Nov 2026, `cf81b2d`.
Decisions: ADR-0013 (+ A1: D61 passwords, D62 no e-mail), ADR-0019 (+ A1: RLS hardening), D59, D63, D65 (no MFA at
go-live, accepted risk). Updated 26 Nov 2026.

## 1. Design summary
- **Local accounts only, no SSO** (ADR-0013, product owner): an admin creates each user (`users:manage`) with an e-mail on
  `ALLOWED_EMAIL_DOMAIN` (default `innovogroup.com`); the server generates a 20-character random password shown **once**;
  the user must change it at first sign-in (`mustChangePassword`). No self sign-up, no self-service reset, no e-mail (D62).
- **Server-side sessions** in PostgreSQL (opaque random token in a cookie; only its SHA-256 is stored), not JWT.
- **RBAC** at the API edge (one permission per route) **plus** PostgreSQL row-level security per project (ADR-0019).

## 2. RBAC matrix (from `packages/contracts/src/reference.ts` `ROLE_PERMISSIONS`)
26 permissions, 4 roles. Each API route declares exactly one access level (`@Public`, `@Authenticated`,
`@RequirePermission`); a route without one is refused (`docs/api/conventions.md` §7b). The committed OpenAPI file records it
per operation as `x-permission` (98 operations: 2 public, 4 session-only, 92 permission-guarded).

| Permission | Admin | Technical Manager | Engineer | Viewer | Routes (OpenAPI ops) |
|---|:-:|:-:|:-:|:-:|---|
| projects:read, kpis:read, submittals:read, sync:read, mapping:read, snapshot:read, comments:read, attachments:read, issues:read | ✓ | ✓ | ✓ | ✓ | 37 |
| comments:write, attachments:write, issues:write, sync:run (upload / analyse / commit a log) | ✓ | ✓ | ✓ | – | 12 |
| submittal:correct (field corrections, conflict decisions; ADR-0012) | – | ✓ | – | – | 3 |
| projects:approve, projects:create, projects:delete, projects:image | ✓ | – | – | – | 10 |
| users:manage (create, reset, disable, role, SharePoint admin) | ✓ | – | – | – | 7 |
| sync:manage (holds, files, undo, review rows) | ✓ | – | – | – | 14 |
| legacy:import, legacy:switch (ADR-0011) | ✓ | – | – | – | 2 |
| snapshot:close, snapshot:reclose (ADR-0010) | ✓ | – | – | – | 4 |
| lessons:write | ✓ | – | – | – | 3 |

Notes: the admin deliberately does **not** have `submittal:correct` (ADR-0012). Project scope: a route with `{projectId}`
answers 404 unless the caller is an admin or a member of that ACTIVE project (never reveals existence). The UI hides
controls from `GET /me` `permissions`, but every decision is made by the API and again by PostgreSQL.

Evidence: `apps/api/test/http/identity.int.test.ts`, `apps/api/test/db/rls-http.int.test.ts` (cross-project and cross-role
access through HTTP), `apps/api/src/common/auth/auth.guard.test.ts`, `e2e/users.spec.ts`, `e2e/auth.spec.ts`; security test
results in `docs/testing/security/`.

## 3. Sessions
| Control | Value | Where |
|---|---|---|
| Cookie | `__Host-innovo_session` in production (httpOnly, Secure, SameSite=Strict, Path=/) | `common/auth/session-cookie.ts`, `app.module.ts` |
| Token | random, stored as SHA-256 only | `docs/data/database.md` §3.10 |
| Idle timeout | sliding, `SESSION_IDLE_MINUTES` (default 120) | `auth.guard.ts` |
| Absolute timeout | `SESSION_ABSOLUTE_HOURS` (default 12, max 168) | `auth.guard.ts`, `platform/config/env.schema.ts` |
| CSRF | double submit: `x-csrf-token` = `__Host-innovo_csrf` = HMAC of the session; plus `Origin` in `ALLOWED_ORIGINS` on every write | `common/auth/request-checks.ts` |
| Revocation | logout, password change, admin reset, role or status change end the user's sessions | `identity/domain/session-effects.ts` |
| Secret rotation | new `SESSION_SECRET` signs everyone out | `docs/ops/runbook.md` "Rotate secrets" |

## 4. Passwords (D61, ADR-0013 A1)
- One rule in `packages/contracts/src/password.ts` used by the API, the mock and the web checklist: 12–200 characters,
  a letter, a digit, a special character, not a common password, not containing the e-mail name, different from the
  current one; failure = 422 `PASSWORD_TOO_WEAK` with `failedRules`. Tests: `packages/contracts/src/password.test.ts`,
  `e2e/passwords.spec.ts`.
- Hash: argon2id, 19 MiB, 2 passes, 1 lane (OWASP minimum profile) — `identity/infrastructure/security-adapters.ts`.
- Brute force: 5 failures in a row → 423 `ACCOUNT_LOCKED` for 15 minutes (`packages/contracts/src/user.ts`), plus a per-IP
  limit of 100 password checks per 15 minutes on `/auth/login` and `/auth/change-password` (`common/auth/login-rate-limit.ts`).
  The real client IP comes from `TRUST_PROXY` = apps subnet + loopback; spoofing check = go-live step 8b.
- Second factor: **none at go-live** (D65, product owner 25 Nov, accepted risk R9). Password-only sign-in relies on the
  controls above; an authenticator-app (TOTP) step can be added later in `identity` (admins first) without changing
  sessions, RBAC or RLS.
- First admin: `submittals admin-create` from an interactive terminal only (password printed once, never to central logs).

## 5. Row-level security (D59, ADR-0019)
- Four database logins: `innovo_migrator` (DDL, migrate job only), `innovo_api`, `innovo_worker` (members of the group
  `innovo_app`: DML only, no DDL / TRUNCATE, audit log insert + select only), server admin (go-live `db-roles` job, then
  removed). None has SUPERUSER or BYPASSRLS.
- Every table ENABLE + FORCE RLS. The API sets `app.user_id` per transaction (`TransactionRunner`, scoped Prisma client);
  policies return only rows of the user's ACTIVE projects; admin rights come from `app_private.principals` (copied from
  `users` by trigger), never from a client setting; `SYSTEM` only for the worker / migrator logins.
- No context = no rows (fail closed). Tests: `apps/api/test/db/rls.int.test.ts` (every table has ENABLE + FORCE, a grant,
  pinned `search_path`), `rls-roles.int.test.ts` (a foreign login that sets `app.user_role=ADMIN` sees 0 rows),
  `rls-runtime.int.test.ts` (concurrent `findUnique` of two actors never mixes), `rls-http.int.test.ts`.
- Residual risks (ADR-0019 A1): SQL injection could call `set_config` (mitigated by parameterised SQL only; HMAC-signed
  context deferred); `users.password_hash` readable by signed-in contexts through the directory policy (follow-up: a
  separate `user_credentials` table). Both in `risk-register.md`.

## 6. OAuth 2.0, OpenID Connect, JWT, SSO — Not applicable (ADR-0013, D63)
| Plan item | Status | What replaces it | How it could be added later |
|---|---|---|---|
| OAuth 2.0 (user authorisation) | Not applicable | Server-side session cookie + per-route permission + RLS | The SharePoint integration already uses OAuth 2.0 **client credentials** (server to server, `SHAREPOINT_AUTH=app`, `Sites.Selected` read) — not a user login. |
| OpenID Connect | Not applicable | Admin-created local accounts, argon2id passwords, lockout | Add an `oidc` sign-in adapter in `identity/infrastructure` (authorisation code + PKCE against Entra ID); map the verified `email` claim to the existing user (still admin-provisioned, same roles, `ALLOWED_EMAIL_DOMAIN`), then issue the same server session. No change to RBAC, RLS or the web (the login page gets a second button). |
| JWT | Not applicable | Opaque random session token, hash in DB, instant revocation | Not recommended for the browser session; ID tokens would be validated once at sign-in only. |
| SSO integration (IdP, token flow, provisioning) | Not applicable | Provisioning = admin creates users on the Users page; deprovisioning = disable (sessions ended at once) | Optional SCIM or Entra group → role mapping after OIDC. Needs a new ADR superseding ADR-0013 and IT's app registration (redirect URI on the web host). |
| Enterprise security policies | Applicable | Domain allow-list, strong passwords (D61), lockout, idle + absolute timeout, no e-mail of secrets (D62), least-privilege DB roles + RLS (D59), secrets only in Container Apps / Key Vault (ADR-0018) | No MFA at go-live (D65, accepted); later an authenticator app (TOTP), admins first, or MFA through SSO (Entra conditional access). Risk R9. |

## 7. Findings
| # | Severity | Finding | Recommendation |
|---|---|---|---|
| A1 | Medium — **accepted (D65)** | No multi-factor authentication for local accounts; admin accounts can create users and delete projects. | Product owner D65 (25 Nov): no MFA for go-live; an authenticator app (TOTP) can be added later, admins first. Meanwhile keep few admins. Risk R9. |
| A2 | Low | Per-IP login limit is per replica (in memory). | Accept; the account lockout is shared. |
| A3 | Low | `users.password_hash` readable by any signed-in database context (ADR-0019 A1 consequence). | Expand / contract to a `user_credentials` table readable only by `AUTH` and the owner. Risk R8. |

Result: the auth design is consistent and tested; SSO / OAuth / OIDC / JWT are not applicable by decision, with a defined
path to add them.
