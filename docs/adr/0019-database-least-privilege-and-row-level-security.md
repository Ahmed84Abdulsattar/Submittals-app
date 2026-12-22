# ADR-0019: Database least privilege and row-level security
- Status: Accepted (amended A1, 25 Nov 2026: see the end; where A1 differs, A1 applies)
- Date: 2026-11-25
- Deciders: database engineer (with the architect's delegation for this ADR), architect; backend, devops and security
  engineers informed (product owner decision D59 b + c)

## Context
D59 asks for security in depth below the API: (b) separate PostgreSQL roles, the runtime without DDL, TRUNCATE or audit-log
changes; (c) PostgreSQL itself returns only the rows of the signed-in user's projects, with admins and the system worker
allowed by explicit policy. Until now the API, the worker and the migrations used one login that owned every table, and
project scoping lived only in the API (the guard's `projectScope` and each repository's `WHERE project_id`). One forgotten
filter (IDOR) would have exposed every project. Constraints:
- **Azure Database for PostgreSQL Flexible Server** (D58, ADR-0018): the admin has CREATEROLE but is not a superuser and
  cannot hand out `BYPASSRLS`; roles are created by that admin at go-live (job `db-roles`).
- **Prisma 7** with the `pg` driver adapter and a connection pool; repositories query through `TransactionRunner.current()`
  (the open transaction, else the shared client). Prisma batches `findUnique` calls made in the same tick **across
  concurrent requests** into one SQL statement outside transactions, and its dataloader runs the batch in the async
  context of whichever caller scheduled it first.
- The guard needs the database before it knows the user (session lookup), sign-in is a public route, and jobs (sync,
  reminders, KPI refresh) have no user at all.
- Existing mechanisms: `app.purge` (ADR-0010 A1, transaction-local), the append-only triggers, the KPI materialized views.

## Options considered
1. **Where the user reaches PostgreSQL.**
   (a) Session-level `set_config(..., false)` on pool checkout, from AsyncLocalStorage. One extra round trip per checkout,
   but **wrong**: the dataloader merges `findUnique` calls of different users into one statement that runs with the first
   caller's settings (a member could get another user's row, or a false 404), and the checkout context is the
   scheduler's, not the caller's.
   (b) One transaction per HTTP request (interceptor). Holds a connection for the whole request, including Graph calls,
   uploads and file I/O; changes the commit semantics of every use case.
   (c) **Transaction-local settings on every transaction**: `TransactionRunner.run` starts each interactive transaction with
   `SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)`; the shared client is a Prisma
   `$extends` client whose `$allOperations` wraps each standalone operation (model and raw) in a batch transaction
   `[set_config, operation]`. Values are bound parameters read from the caller's actor when the operation is awaited;
   batching can only merge operations of the same transaction. Cost: 3 extra round trips per standalone operation,
   1 per interactive transaction. Chosen: (c).
   (d) HMAC-signed context checked by a SECURITY DEFINER function (protects even against SQL injection that calls
   `set_config` itself). Stronger, but needs a key shared between the API and the database and pgcrypto; deferred (see
   Consequences).
2. **Admin and system access.** (a) A `BYPASSRLS` login for the worker: not grantable on Azure Flexible Server, and the
   worker would bypass even by accident. (b) **Explicit policy branch** `app.user_role IN ('ADMIN','SYSTEM')`. Chosen: (b).
3. **Materialized KPI views** cannot carry policies. (a) Revoke and expose **filtering `security_barrier` views**
   (`v_kpi_latest`, `v_kpi_monthly`) with the same rule; (b) replace them by plain views (slower). Chosen: (a); the refresh
   runs as the owner (SECURITY DEFINER) and switches to SYSTEM inside, so the counts never depend on who triggered it.

## Decision
1. **Roles** (`docs/ops/db-roles.sql`, run by the server admin; ADR-0018 jobs):

   | Role | Login | May | Used by |
   |---|---|---|---|
   | `innovo_migrator` | yes | owns every object (public + jobs schema); DDL. Subject to the policies (FORCE): its sessions say `app.user_role = SYSTEM` (connection option / `SET`) to see rows | migrate job only: `prisma migrate deploy`, `pg-boss migrate`, seed / reset-admin |
   | `innovo_app` | no | `SELECT/INSERT/UPDATE/DELETE` on data tables; `SELECT/INSERT` on `audit_log`; `SELECT/INSERT/DELETE` on snapshots and `login_attempts`; the four views; `EXECUTE refresh_kpi_views()`; sequences; DML on the jobs schema. **No** DDL, TRUNCATE, ownership, `_prisma_migrations`, direct materialized views | group role |
   | `innovo_api` / `innovo_worker` | yes | member of `innovo_app` (same rights, separate logins: audit, connection limits 60 / 20, revoke one without the other) | api / worker containers |

   None has SUPERUSER, CREATEDB, CREATEROLE, REPLICATION or BYPASSRLS. Migration `20261125100000_rls_least_privilege`
   creates `innovo_app` where the migrator may (local, CI, on-prem) and otherwise skips with a NOTICE; the grants live in
   `app_grant_runtime_privileges()`, called at the end of the migration and by `db-roles.sql`. **A later migration that
   adds a table** adds it to that function (CREATE OR REPLACE), enables + forces RLS with a policy, and calls it; the
   schema test fails for a table without RLS or without a grant. **A later data migration** (UPDATE / INSERT / DELETE of
   rows) starts with `SET app.user_role = 'SYSTEM';`, otherwise it silently changes nothing under FORCE. Custom settings
   cannot be preset per role or per function without superuser (verified against a CREATEROLE-only admin, as on Azure),
   so `refresh_kpi_views()` switches the transaction-local value in its body and restores the caller's.
2. **Context** (`src/platform/actor-context`, pure Node AsyncLocalStorage): every HTTP request gets a holder (middleware
   registered by `PrismaModule`, after the body parsers) that starts as **`auth`**; the auth guard calls
   `actorContext.bindUser(id, role)` right after the session is validated (the role comes from the database, not the
   request). Job handlers run as **`system`** (`JobCatalog`); `actorContext.runAsSystem(fn)` is for system work started
   on a user's behalf and must wrap a `TransactionRunner.run`, never run inside one (`ActorChangedInTransactionError`).
   No context at all = `app.user_role = ''` = no rows (fail closed).
3. **Settings → policies.** `app.user_id` (uuid or ''), `app.user_role` (`ADMIN`, `TECHNICAL_MANAGER`, `ENGINEER`,
   `VIEWER`, `SYSTEM`, `AUTH`, ''). Helper functions `app_user_id()`, `app_user_role()`, `app_is_privileged()` (ADMIN or
   SYSTEM), `app_is_signed_in()`, `app_member_project_ids()` (ACTIVE projects the user is a member of: PENDING and ARCHIVED
   stay admin-only, as at the edge). Policies call them as `(SELECT f())` so they are evaluated once per statement.
   Every table has **ENABLE + FORCE** row-level security:
   - project data (`submittal_rows`, `corrections`, `comments`, `attachments`, `location_values`, `project_images`,
     `month_snapshots`): privileged or member, read and write;
   - `source_files`, `sync_runs`: also the uploader while the Project Code is unresolved; their children (`sync_holds`,
     `row_warnings`, `skipped_rows`, `review_rows`) and `month_snapshot_rows` follow their parent row;
   - `projects`: read = privileged or active member; write = privileged. `project_members`: own rows, write privileged;
   - reference lists: template lists for signed-in users, a project's own set for its members; writes privileged;
     `mapping_profiles` likewise (legacy profiles by project code);
   - company-wide `issues`, `lessons` (D46): every signed-in user;
   - identity: `users` readable by signed-in users and `AUTH`, a user updates only their own row, and a trigger refuses a
     change of role, status or e-mail outside ADMIN / SYSTEM; `sessions` own rows (+ `AUTH`, privileged);
     `login_attempts` `AUTH` and privileged; `integration_state` privileged only;
   - `audit_log`: insert as yourself (or `AUTH` / privileged), read privileged, own entries and your projects' entries;
     UPDATE / DELETE have no grant (and the trigger still refuses them).
   Referential-integrity checks bypass RLS (PostgreSQL rule), so foreign keys keep working across policies.
4. **Unauthenticated routes** run as `AUTH`: identity tables only, never project data; `/api/health` works under any context.
5. **Purge guard** (ADR-0010 A1): `app.purge = on` is honoured only in an ADMIN or SYSTEM transaction (or a superuser /
   BYPASSRLS maintenance session).
6. **Tests** run the whole API integration suite as the restricted login (`TestDatabase.url` = `innovo_app_test`, member of
   `innovo_app`; fixtures use the superuser `ownerUrl`). `test/db/rls.int.test.ts` proves isolation with raw SQL through
   the restricted connection, `rls-runtime.int.test.ts` the Prisma side (incl. concurrent `findUnique` of two actors) and
   measures the overhead.

## Consequences
+ A forgotten `WHERE project_id` or an IDOR returns nothing instead of another project's data; DDL, TRUNCATE and audit
  rewrites are impossible for the running app even with arbitrary SQL.
+ Admin and system access is explicit and visible in the policies; works on Azure without BYPASSRLS.
− **Overhead**: +1 round trip per interactive transaction, +3 per standalone operation; measured in docs/data/database.md
  §9 (local) — on Azure (same region, private network, about 0.5 ms per round trip) expect roughly +1.5 ms per standalone
  query. Read-heavy use cases can group their reads in one `TransactionRunner.run` to pay once.
− The settings are not a secret: SQL that an attacker can inject runs on the same connection and could call `set_config`
  itself. RLS therefore protects against broken access control in the code, not against SQL injection; injection stays
  covered by parameterised SQL only (no concatenation, D59 d tests). Option 1(d) (signed context) is the follow-up if that
  risk must also be covered in the database.
− `users.password_hash` is readable through the user directory policy by any signed-in context; the follow-up is a
  separate `user_credentials` table (expand / contract) readable only by `AUTH` and the user.
− Maintenance SQL as the migrator must say SYSTEM first (`PGOPTIONS='-c app.user_role=SYSTEM'` or `SET`); a superuser
  bypasses RLS altogether. `scripts/db` backup / restore do both (`--enable-row-security` + the option) and re-apply the
  runtime grants after a restore.
− Every new table needs a policy and a grant (enforced by the schema test).

## Amendment A1 (25 Nov 2026, security review findings R1-R6; migration `20261125110000_rls_hardening`)
The decision above trusted the two settings from any connection, took admin rights from `app.user_role`, let the api
use SYSTEM and unlocked purges with a client-settable setting. Changed:
1. **R1, trusted connections only.** `app_user_id()` / `app_user_role()` read the settings only when the *connected login*
   (`session_user`; inside a SECURITY DEFINER function `current_user` is the owner, the session stays the caller's) is a
   member of `innovo_app` (or `innovo_migrator`). Any other login gets NULL / '' and therefore no rows, whatever it sets
   (test `rls-roles.int.test.ts`: a person's login with SELECT on every table, `SET app.user_role = 'ADMIN'`, 0 rows).
   **No human gets app credentials**; by default there is no personal database login in production. Optional break-glass
   read-only role: a personal login with `SELECT` grants, NOT a member of `innovo_app`; it sees no rows (policies are
   FORCEd and its settings are ignored). If an investigation needs data, the server admin restores a backup into a separate
   database (docs/data/database.md section 8) rather than widening a policy. The api and worker credentials carry the
   app's full authority (any `app.user_id`, including an admin's): they exist only as Container Apps secrets (compose: the
   values file) and are never given to a person.
2. **(d) Admin from the users table.** A user's role is never read from a setting: `app_principal_role()` (SECURITY DEFINER,
   pinned search_path) looks `app.user_id` up in `app_private.principals`, a copy of (id, role, active) kept by triggers on
   `users` (a policy cannot read `users` itself without recursing into the policies of `users`, which FORCE as well).
   `app_is_privileged()` = SYSTEM or an ACTIVE ADMIN; `app_is_signed_in()` = an ACTIVE user; a disabled user sees nothing.
   The schema `app_private` is reachable by the owner only.
3. **R3, SYSTEM only for the worker and the migrator** (members of `innovo_worker` / `innovo_migrator`, or inside a function
   owned by the migrator); `innovo_api` is refused (no rows). The api therefore runs everything as the user: a member's
   upload updates its own project's file header and Lists (policies allow members; trigger
   `projects_guard_privileged_columns` keeps code, status, rejection target and approval to ADMIN / SYSTEM). The api paths
   that must see past the user are SECURITY DEFINER functions: `refresh_kpi_views()`, `app_session_by_token_hash()` (the
   guard's lookup), the purge functions. The worker (pg-boss handlers) runs as SYSTEM on `innovo_worker` (decision **e**);
   the pg-boss schema is migrated by the migrator (`pg-boss migrate`), the runtime has DML only there and starts pg-boss
   with `migrate: false`.
4. **(c) Purge.** `app.purge` is gone. The runtime role has no DELETE on `corrections`, `month_snapshots`,
   `month_snapshot_rows`; `forbid_change_unless_purge()` allows a DELETE only by the table owner, i.e. inside
   `app_purge_file_corrections(file)`, `app_purge_project_corrections(project)`, `app_purge_project_snapshots(project)`
   (SECURITY DEFINER, EXECUTE for `innovo_app` only, each checks `app_is_privileged()`). No policy or trigger trusts a
   client-settable setting as a bypass any more (SYSTEM / AUTH are gated by role membership).
5. **R2, AUTH narrowed.** AUTH has no access to `sessions` (the guard uses the lookup function; login writes the session
   after the password check, as the user) and may change on `users` only `failed_login_count`, `locked_until`,
   `last_login_at` (trigger); it may still read `users` (find by e-mail) and write / read `login_attempts`. AUTH no longer
   writes `audit_log`.
6. **R4.** Every function in `public` runs with `search_path = public, pg_temp`; `innovo_app` has no TEMPORARY privilege
   (db-roles.sql: only the migrator, which a migration needs).
7. **R6.** `rls.int.test.ts` fails when a table of `public` lacks ENABLE or FORCE, lacks a grant, a function lacks the
   pinned search_path, or the objects are not owned by the (non-superuser) migrator.

**Do not over-trust RLS (N2).** Whoever holds the innovo_api (or innovo_worker) credentials can act as any user: AUTH
reads users, and the client sets app.user_id, so it can name an admin. That is the accepted residual of R1 (app credentials
are never given to people). A break-glass personal role must be a member of neither innovo_app nor innovo_migrator.
db-roles.sql grants innovo_migrator to the server admin (to hand the database over), so that admin login is effectively
SYSTEM until the admin login is removed from the platform at go-live step 11b. `app_session_by_token_hash()` and
`refresh_kpi_views()` switch to SYSTEM in their body (a `SET app.user_role` clause on a function needs superuser for a
custom setting, verified against a CREATEROLE-only admin as on Azure); on any error the (sub)transaction rollback restores
the setting.

**Residual risk and recommendation.** SQL injected through the api connection could still `set_config('app.user_id', …)`
to an admin's id. Mitigations in place: every query is parameterised (Prisma or `Prisma.sql`; the security review confirmed no unsafe
raw SQL), injection tests (D59 d). Option 1(d), an HMAC-signed context (`app.ctx = payload.signature`, verified by the
STABLE SECURITY DEFINER helper with a key only the owner can read), would close it in the database; cost: a key shared by
the api and the database (rotation = migration + secret), pgcrypto on Azure, an HMAC per statement (once, InitPlan) and a
signing step in the client wrapper. **Recommendation: not now**; revisit if raw SQL grows or a pen test finds an
injection. Testing runs the app on a login that is api and worker at once (one process); a separate api-only login proves
R3 (`rls-roles`, `rls-http`).

## Amendment A2 (22 Dec 2026): every app session runs in UTC

**Found.** `@prisma/adapter-pg` 7.10.1 sends a DateTime as its UTC clock time without a zone and reads `timestamptz`
without its offset. On a server whose time zone is not UTC (the embedded PostgreSQL of a local install, or an
on-premise server, in Asia/Dubai) every instant the app wrote was stored 4 hours early and read back 4 hours late, while
database `now()` values (column defaults, triggers) were right, so the two disagreed. Azure Database for PostgreSQL runs
in UTC and was not affected. The integration tests found it on this machine.

**Decision.** `createPrismaClient` (`src/database/create-prisma-client.ts`, the one factory of the API, the worker, the
seed and the CLIs) starts every connection with the startup option `-c TimeZone=UTC`, next to `-c app.user_role=SYSTEM`
when the caller asks for it. The per-transaction RLS settings of this ADR are unchanged. Business days and months stay
in the app's business time zone (`BUSINESS_TIME_ZONE`, computed in TypeScript); no SQL depends on the session zone (the
`date_trunc('month', …)` in the views works on DATE columns). pg-boss uses node-pg directly, which keeps offsets.
`test/dbtests/time-zone.int.test.ts` sets its database to Asia/Dubai and checks reads, writes and `now()`.

**Consequences.**
- A `DATABASE_URL` must not carry `?options=…`: node-pg lets the URL win over the startup options, which would drop the
  UTC setting and the SYSTEM role (`.env.example` says so).
- A connection pooler in front of PostgreSQL must pass the `options` startup parameter through (none is used today).
- A database that already ran in a non-UTC zone holds older app-written times 4 hours early, while its `now()` values
  are right, so one uniform shift cannot repair it. Only the local development database was affected; its data is
  test data.
