# ADR-0014: Backend runtime foundation — one build for API and worker, platform kernel, events, jobs, boundaries
- Status: Accepted
- Date: 2026-11-17
- Deciders: Architect, engineering team, step B1

## Context
Step B1 creates `apps/api`. ADR-0001 fixes NestJS + Prisma + pg-boss, ADR-0002 fixes "Docker images, PostgreSQL only,
vendor SDKs behind adapters", docs/02 §3 fixes the modules and their arrows. Still open were: how the API and the worker are
built and started, where cross-cutting code (config, time, events, jobs) lives, what an event between modules looks like,
how jobs are declared, and how CONTRIBUTING.md §4 is enforced for the backend. Constraints found while building it:
- The workspace packages (`@innovo/domain`, `contracts`, `importer`) export **TypeScript source** (`./src/index.ts`).
- NestJS 12 is **ESM-only**; Nest DI by class needs **decorator metadata**.
- The process may run on a closed on-prem server: no runtime downloads.

## Options considered
1. **Build:** (a) `tsc` to `dist` — cannot run the TS-source workspace packages; (b) tsup/esbuild — no decorator metadata;
   (c) SWC — extra toolchain next to Vite/oxc; (d) **tsdown** (Rolldown + oxc) — bundles the workspace packages, emits
   decorator metadata from tsconfig, same oxc transformer Vitest 5 already uses. Chosen: (d).
2. **Events:** (a) Nest `EventEmitter2` with string names — untyped, a second library; (b) a global event-map interface
   merged by every module — couples the kernel to every module; (c) **typed event definitions owned by the publisher**
   (`defineEvent<Payload>('module.Name')`, exported from its `index.ts`) and a small bus port. Chosen: (c).
3. **Jobs:** use pg-boss directly in modules vs. a **`JobQueue` / `JobRegistry` port** with a pg-boss adapter and an
   in-memory test double. Chosen: the port (pg-boss stays replaceable and modules testable without a database).
4. **Worker:** a separate app vs. **the same build with a second entry point**. Chosen: the same build (ADR-0002 "worker =
   same image, different command").

## Decision
1. **One build, two entry points.** `tsdown` bundles `src/main.ts` → `dist/main.js` (HTTP API) and `src/worker.ts` →
   `dist/worker.js` (no HTTP server) with the `@innovo/*` packages inlined; npm dependencies stay external. Both call
   `AppModule.forRoot(config, role)` (`src/app.module.ts`), so both load **every module**; the role only changes what the
   job queue does. `pnpm --filter @innovo/api dev` rebuilds on change and restarts both processes (`DEV_PROCESSES`).
   Node reads `.env` with `--env-file-if-exists` (no dotenv dependency); containers get real env vars.
2. **Platform kernel `src/platform/`** (owner: architect), imported only through each part's `index.ts`:
   - `config/` — every env var validated with Zod **before** Nest starts (`loadConfig`): per-variable schema, then
     cross-field rules (SharePoint mode, storage driver, SMTP, production secrets), all problems reported at once by
     variable name (never the value), exit code 78. Typed, frozen `AppConfig` injected as `APP_CONFIG`. Only this folder
     reads `process.env` (ESLint). `.env.example` documents each variable; a test keeps both in sync.
   - `clock/` — `Clock` port (`now()`, `today()`); **business dates are calendar dates in `BUSINESS_TIME_ZONE`**
     (default `Asia/Dubai`, the zone the product owner used for month ends), never the server's zone. Tests pin a `FixedClock`.
   - `events/` — `EventBus` port + `InProcessEventBus` (see 3).
   - `jobs/` — `JobQueue` (send) + `JobRegistry` (handle, schedule) ports, pg-boss adapter, in-memory test double (see 4).
   - `json.ts` — `JsonObject`: event payloads and job data are plain JSON (type aliases), so they can cross a process later.
   `src/common/` (HTTP layer, API engineer) and `src/database/` (Prisma, database engineer) sit beside it; none of the three
   imports a module. Ports the edge needs (`SESSION_STORE`, `PROJECT_ACCESS`) are declared in `common` and implemented by
   `identity` / `projects` (B1: deny-all placeholders so the app boots).
3. **Domain events between modules.** The publisher defines each event in `application/events.ts`
   (`defineEvent<Payload>('<module>.<PastTense>')`) and exports it from `index.ts`; a subscriber imports it from there, so
   the arrow "subscriber → publisher index" is visible to dependency-cruiser and matches docs/02 §3. Semantics: publish
   **after** the transaction commits; handlers run in-process, in subscription order, awaited; a failing handler is logged
   and does not fail the publisher or other handlers; anything that must not be lost is enqueued as a job by the handler.
   *(17 Dec 2026)* Where losing the event itself would lose work, the publisher uses `publishOrFail`: a failing handler fails
   the publish, so the SharePoint poll keeps its position and reads the same changes again at the next poll.
   Payloads may gain fields; renaming/removing one needs the architect. Defined now (B1, so B2 teams share one contract):
   `integrations/sharepoint.SourceFileChanged`, `importing.LogSynced | SyncFailed | SyncHeld`,
   `submittals.CorrectionApplied | CorrectionConflictRaised`, `reporting.MonthClosed`. [**A5: all but the SharePoint events removed.**]
4. **Jobs.** `defineJob<Data>('<module>.<kebab-name>', { concurrency, retryLimit, retryDelaySeconds, expireInSeconds })`.
   `concurrency` is ours, mapped to pg-boss policies: `parallel` (standard), `one-active` (singleton — e.g. one sync per
   source file with `send(job, data, { key: sourceFileId })`), `one-waiting-one-active` (stately — pollers). Modules
   register handlers and cron schedules (in `BUSINESS_TIME_ZONE`) in `onModuleInit`; the **api** process only sends,
   the **worker** process also consumes and applies schedules. Queues live in schema `JOBS_SCHEMA` (default `pgboss`) of
   the same database; pg-boss creates/migrates it itself (not Prisma). More throughput = more worker containers.
5. **Boundaries enforced in CI** (`apps/api/arch-rules.cjs`, loaded by `.dependency-cruiser.cjs`; `pnpm arch:check`):
   module → module only via `index.ts` and only along the arrows of docs/02 §3 (an unknown module folder fails);
   module `domain/` imports only itself and `@innovo/domain` (no Nest, npm or node built-ins); `application/` never imports
   its `http/`/`infrastructure/`, `src/database` or `src/common`, and of npm only `@nestjs/common` (DI decorators) and
   `zod`; `http/` never reaches repositories or the database; Prisma/pg only in `src/database` and module
   `infrastructure/`; pg-boss only in `platform/jobs/infrastructure`; Microsoft Graph / MSAL only in
   `integrations/sharepoint/infrastructure`; Azure/AWS/SMTP SDKs only in an `infrastructure/`; `xlsx` only in
   `packages/importer`; `apps/web` and `apps/api` never import each other. ESLint (apps/api) adds: no `process.env`
   outside `platform/config`; no `throw new Error` in module `domain/` / `application/` (typed `DomainError`s).

## Consequences
+ B2 engineers fill `domain/ application/ infrastructure/ http/` of their module only; wiring, events, jobs and config exist.
+ API and worker cannot drift: same modules, same config, same image; scaling the worker is a replica count.
+ Tests boot the real composition root without PostgreSQL (`jobsDriver: 'in-memory'`, stubbed Prisma, fixed clock).
− The in-process bus does **not** cross processes: an event published in the worker (e.g. `LogSynced` after a sync) is
  not seen by handlers in the API process. Rule until a relay exists: cross-process reactions go through a job or the
  database (e.g. `reporting` reads KPIs from SQL views refreshed by the worker, not from an API-memory cache) [**A5: the
  counts are written with the rows; see ADR-0020, ADR-0030**]. If an
  API-side cache is needed, add a Postgres `LISTEN/NOTIFY` relay adapter behind `EventBus` (payloads are already JSON).
− No outbox: an event can be lost if the process dies between commit and publish. Acceptable for cache refresh and
  notifications; anything critical is sent as a job by the use case itself (durable once `send` returns), or a later
  ADR adds a transactional outbox.
− A new module or arrow needs three edits in one PR: the folder, `ALLOWED` in `apps/api/arch-rules.cjs`, docs/02 §3.

## Amendment A1 (2026-11-17): local development without a .env file, admin rights or Docker
**Context.** The development laptop has no admin rights and no Docker, and the development tooling must not create or read `.env*` files
(user permission rule). The API refuses to start without `DATABASE_URL` and `SESSION_SECRET` (decision 2), so the default
`pnpm dev` could not run.

**Decision.** A dev runner, `scripts/dev/api-dev.mjs` (`pnpm dev` = with the web app, `pnpm dev:api` = without), builds
the environment of its child processes with this precedence: **shell variables > the user's own `.env` (optional, never
written by tooling) > safe development defaults** (`scripts/dev/dev-env.mjs`). The defaults are `NODE_ENV=development`,
`DATABASE_URL` = db's embedded PostgreSQL (`pnpm db:local`, `127.0.0.1:54329`, dev-only user), a **random
`SESSION_SECRET` per run**, `STORAGE_DRIVER=local` in `<repo>/var/storage`, `SHAREPOINT_ENABLED=false`, no SMTP (mails
logged), `ALLOWED_EMAIL_DOMAIN=innovogroup.com` and `ALLOWED_ORIGINS=http://localhost:3000`. The runner prints the names of the
defaulted variables, never values. It refuses `NODE_ENV=production`. Steps: start the embedded database when
`DATABASE_URL` was defaulted and port 54329 is closed (wait for its ready line) → `prisma migrate deploy` (idempotent) →
`apps/api` `dev` (tsdown watch, restarts API + worker) → optionally `apps/web` `dev` (still the mock API until B3). Ctrl+C
stops what the runner started; the database it started is stopped cleanly with `pnpm db:local:stop` (`pg_ctl -m fast`).
`scripts/dev/with-dev-env.mjs` runs any other pnpm command (seed, studio) with the same environment.

**Consequences.**
+ `pnpm i && pnpm dev` works on a locked-down laptop; a `.env` is optional and always wins.
+ The application itself is unchanged: in containers and production every variable is still required and validated (the
  defaults exist only in the dev runner, never in `apps/api`).
− Sessions end on every `pnpm dev` restart (new secret). Set `SESSION_SECRET` in the shell or a `.env` to keep them.
− The runner is plain Node ESM outside the workspace packages; its pure part has `node --test` tests (`pnpm test`).

## Amendment A2 (2026-11-25): production hardening and operations entry points (D58)
**Context.** Go-live on Azure Container Apps (D58, ADR-0018) needs the API to refuse unsafe settings, to be probed and
stopped cleanly by the platform, and to be operated (migrate, first admin, SharePoint check) from the same image.

**Decision.**
1. **Production refusal** (`platform/config/production.rules.ts`, `NODE_ENV=production` only, exit 78, variable names
   only): `SESSION_SECRET` placeholder or < 128 bits estimated entropy; `ALLOWED_ORIGINS` empty or not public `https://`;
   `DATABASE_URL` on `*.database.azure.com` without `sslmode=require|verify-ca|verify-full`, or with development
   credentials / port; relative `STORAGE_LOCAL_PATH`; Azurite or `http` Azure connection strings; no `SMTP_HOST` unless
   `SMTP_DISABLED=true`; SharePoint app mode without `SHAREPOINT_AB_FOLDER` or with a non-https site. Swagger is off by
   default in production. `TRUST_PROXY` accepts an address / CIDR list (preferred; Azure: the Container Apps subnet + `loopback`) or a
   hop count of appending proxies (compose: 1).
2. **HTTP edge** (`src/common`): extra security headers, per-address sign-in rate limit (`LOGIN_RATE_LIMIT_PER_IP` per
   15 minutes, in memory per replica, on top of the per-account lockout; 429 `TOO_MANY_REQUESTS` + `Retry-After`),
   `__Host-` prefixed cookies in production, 413 `PAYLOAD_TOO_LARGE` for oversized JSON, JSON logs with ISO time and level
   names (Nest's own lines routed into pino), tokens and secrets always redacted and e-mail recipients in production.
3. **Probes**: `GET /api/health` is liveness only (no dependency, so a database outage does not restart every replica);
   `GET /api/ready` checks PostgreSQL and a storage round trip (cached 60 s) and answers 503 while shutting down.
4. **Graceful shutdown** (`src/shutdown.ts`): SIGTERM → not ready → (3 s in production) → stop accepting and finish open
   requests → stop pg-boss (running jobs finish) → close Nest (Prisma last), within `SHUTDOWN_GRACE_SECONDS` (25).
5. **Operations CLIs, same build**: `dist/db.js` (`migrate`, `migrate:status`, `seed`, `admin:create`, `admin:reset`;
   Nest-free, `src/database/seed/cli.ts`) and `dist/sharepoint-check.js` (app mode; the admin endpoint
   `POST /api/integrations/sharepoint/check` covers both modes). `admin:create` refuses when an administrator exists
   (exit 3). `prisma` is a runtime dependency so the image can migrate.

**Consequences.**
+ A misconfigured production container stops at start with a list of what to fix; probes and SIGTERM behave as Container
  Apps expects. − The rate limit is per replica (N replicas allow N × the limit); the account lockout stays the shared limit.

## Amendment A3 (2026-11-25): no e-mail (D62) and pg-boss DDL (JOBS_MIGRATE)
1. **No e-mail (D62).** The `notifications` module (SMTP client, mailer, event handlers, weekly overdue reminder) and the
   reporting open-month reminder job are removed, with `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
   `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_DISABLED` and the production rule "no `SMTP_HOST` unless `SMTP_DISABLED=true`" of A2.
   A left-over `SMTP_*` variable is ignored. The notices are read live by admins (ADR-0013 A1).
2. **pg-boss DDL.** `JOBS_MIGRATE` (default `true` outside production, `false` in production): whether pg-boss creates and
   migrates its schema at start. In production the runtime roles have DML only (ADR-0019) and the migrate job's
   `pg-boss migrate` step owns the DDL. Creating a queue at run time is DML only (a row in the queue table; no per-queue
   partition is used).

## Amendment A4 (2026-12-21): worker replicas — safe with N, run with one
**Context.** Three documents gave two answers: docs/02 §2, `docs/architecture/deployment.md` and `infra/azure/README.md`
said "exactly one worker"; decision 4 above, docs/02 §8 and the header of `src/worker.ts` said "scale by adding
workers". A rolling deploy already starts the new worker revision next to the old one, so two workers do run at once.

**Decision.** The worker code is **correct with any number of replicas**; production runs **one** replica.
- Correct with N, because no job depends on running in only one process:
  - every scheduled job (SharePoint poll, month-end, the nightly prunes and sweeps, the reclassify and register-index
    scans) uses the `one-waiting-one-active` policy (pg-boss "stately"): at most one runs and one waits across all
    workers; pg-boss sends each cron tick once, whatever the number of workers;
  - one sync per source file (`importing.sync-file`, `one-active` with `key: sourceFileId`), one close per project +
    month (`reporting.close-month`, `one-active`), one reclassify per log (`submittals.reclassify-log`, `one-active`)
    and one index rebuild running and one waiting per log (`submittals.register-index-log`, keyed by log), each enforced
    by pg-boss in the database, across workers;
  - every write to a log (sync, correction, index rebuild, reclassify) takes the per-log advisory lock first
    (`lockLog`, `src/database/queries/log-lock.queries.ts`), and the replacement of a project's Lists a second lock
    (`lockProjectLists`), so two workers on one log run one after the other;
  - in-memory state of a worker is a cache that is exact by its stamp (ADR-0020), never a source of truth;
  - the start-up `register-index-scan` sent by each worker is absorbed by the stately queue.
- Run with one, because of memory and connections, not correctness: an import reads the whole workbook in memory
  (files up to 15 MB, up to 200 MB unpacked) in a 2 GiB container, and the `innovo_worker` login has a connection
  limit of 40 sized for one worker × 2 overlapping revisions (`infra/azure/README.md`, "Sizing"). A second replica needs
  the role limit raised first (`docs/ops/db-roles.sql`, database engineer).
- Throughput: one worker handles one job at a time per queue (`boss.work` without local concurrency), so a second
  replica is the lever when the register-index rebuild after a deploy or the nightly jobs get too slow.

**Consequences.**
+ One statement everywhere: docs/02 §2 and §8, `deployment.md` and the Azure README say "1 replica, safe with more".
+ A rollout that overlaps the old and new worker is a supported case, not luck.
− No test runs two worker processes against one queue yet; the guarantees above come from pg-boss policies and the
  advisory locks, each tested on its own (`log-lock`, the job definitions).

## Amendment A5 (2026-12-21): two events, one error filter, reconciled schedules, traced log lines
**Context.** Decision 3 defined eight events "so B2 teams share one contract". By December six had no subscriber: the
KPI counts are written with the rows (ADR-0020, ADR-0030), failed and held syncs are read from the sync runs (D62), the
conflict list and closed months are read from their tables. Domain errors reached HTTP three ways (a global table, four
interceptors with local tables, four `@Catch` filters), so an unlisted code was 400 on one route and 500 on another.
The worker never removed a stored schedule (pg-boss keeps it until unscheduled) nor updated a changed queue option. Log
lines written inside a use case or a job carried no request or job id. The first consequence below still spoke of
"SQL views refreshed by the worker", which is no longer how the counts are kept.

**Decision.**
1. **Events.** `importing.LogSynced`, `SyncFailed`, `SyncHeld`, `submittals.CorrectionApplied`,
   `CorrectionConflictRaised` and `reporting.MonthClosed` are removed with their definitions and publishes. Two events
   remain, `integrations/sharepoint.SourceFileChanged` and `SourceFilesGone`: they keep the integration from importing
   `importing` (ADR-0009), each handler only sends a job, and both are published with `publishOrFail`. A new event is
   added only together with its first subscriber; "planned" events are not defined ahead.
2. **One error filter.** `common/problem/problem.filter.ts` (`ProblemFilter`) is the only exception filter. Every business
   error is a `DomainError` (from `@innovo/domain`) with a `code`; each module exports one `DomainProblemTable`
   (`<MODULE>_PROBLEMS` from its `index.ts`, kept in `http/<module>-problems.ts`) that maps each code to a problem code
   and optionally the field, the rule id, `Retry-After` and extra body members. The composition root lists the tables
   in `src/domain-problems.ts` (`DOMAIN_PROBLEM_TABLES`) and passes them to `CommonModule.forRoot`; `DomainProblems`
   (`common/problem/domain-problems.ts`) also holds the errors of `packages/domain` (`DOMAIN_ERROR_PROBLEM` in the
   contracts) as its base table; a code listed twice stops the start. Every answer names the rule in `errors[0].code`. An
   unlisted domain code answers 400 `VALIDATION_FAILED`; a code mapped to `INTERNAL`, or anything that is not a known
   error, answers 500 `INTERNAL` with the request id, and the cause goes only to the log. `Retry-After` is data in the
   table (fixed or read from the error), e.g. `WorkbookReaderStoppedError` (process shutting down) → 503 `SERVICE_BUSY`.
   A route whose upload is too large answers its own domain error through `@UploadTooLarge(...)`
   (`common/http/upload-too-large.ts`), which the same filter maps. The four module interceptors and four module filters
   are removed. `src/domain-problems.test.ts` checks that every domain error code raised in `modules/**` and
   `packages/domain` is in exactly one table, and that no table lists a code nothing raises.
3. **Jobs.** Each module keeps its job definitions in `application/jobs.ts` and registers handlers and schedules in
   `application/jobs.registration.ts`. At start the worker applies the declared schedules and **removes stored schedules
   no module declares** (a removed job, or the poll when `SHAREPOINT_ENABLED=false`); it **updates a stored queue's
   retry and expiry options** that differ from the definition and logs a warning for a policy pg-boss cannot change in
   place (the queue must then be recreated by hand, runbook). Reconciling removes **schedules only**: jobs already
   waiting in the queue of a removed definition are not deleted; no worker takes them, and they stay in the queue
   table until pg-boss's retention removes them. A **rollback** is the same start with the older image: its worker
   removes the schedules the newer release added and sets the queue options back to the older definitions; the next
   roll forward restores both. A job the newer release queued for a job both releases know runs on the older handler,
   so job data, like event payloads (decision 3), may only gain fields between releases.
4. **Traced log lines.** The request id (HTTP) or the job name and id (worker) is kept in `actorContext`
   (`platform/actor-context`, AsyncLocalStorage) and added to every log line by the logger's mixin. The worker writes one
   line per job attempt (name, id, retry count, duration, outcome).
5. **One unit of work and one audit trail.** `UNIT_OF_WORK` (run work in one transaction, optionally the consistent
   view of the database, `{ consistent: true }`) and `AUDIT_TRAIL` (append one entry: action, entity, project, before, after, reason)
   are ports in `src/platform/persistence`, implemented once in `src/database/prisma-persistence.ts` and provided by
   `PrismaModule`; `platform/persistence` holds only these two and their test fakes (`testing.ts`). The per-module
   copies (nine unit-of-work and eight audit adapters) are removed: a module turns its event into an `AuditRecord` with
   a pure mapper (e.g. `attachmentAudit`, `importAuditRecord`) and writes it through `AUDIT_TRAIL`. The audit of exports
   (`export.created`) is `ExportAudit` in `submittals`, which `reporting` uses through `submittals/index.ts`. One direct
   writer is left, the nightly file-history prune of `importing` (ADR-0032 §2).
6. **Concurrency inside one worker.** Each queue runs its jobs one at a time in a worker, whatever the policy;
   `parallel` only means several workers may take jobs of the same queue at once (`platform/jobs/job.ts`).

**Consequences.**
+ Docs/02 §4b and §7 describe what the code does; a reader no longer looks for subscribers that do not exist.
+ Every route answers the same code the same way; the problem tables are data a test can check.
+ A removed or disabled schedule stops creating jobs nobody consumes.
− The first consequence of this ADR now reads: cross-process reactions go through a job or the database; the counts
  are written in the transaction that changes the rows (ADR-0020, ADR-0030), not refreshed by the worker.
− Queue depth and the oldest waiting job are still not reported (docs/02 §10).
