# Data model

Source of truth: [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) (41 models, 22 enums) and the SQL
migrations in `apps/api/prisma/migrations/` (CHECK constraints, partial unique indexes, triggers, views and row-level
security cannot be expressed in Prisma). Design notes, index list, backup and restore:
[docs/data/database.md](../data/database.md). Decisions: ADR-0007 (import contract), ADR-0010 (snapshots), ADR-0011
(legacy importer), ADR-0012 (corrections), ADR-0017 (disciplines, company-wide issues), ADR-0019 (row-level security),
ADR-0020 (log versions), ADR-0029 (register index), ADR-0030 (KPI digest per log).

Conventions: UUID primary keys (`gen_random_uuid()`), snake_case tables and columns, `created_at` / `updated_at` /
`created_by` where it makes sense, timestamps `timestamptz(3)`, business dates `date`. Code lists (status codes,
disciplines, categories, material items) are **data**, never enums; the enums hold closed system sets only (`LogType`
SD / MS / AB, `RevisionState` L / S / X, `UserRole`, `SyncRunStatus`, …).

## 1. Overview
```mermaid
erDiagram
  TEMPLATE_VERSION ||--o{ REFERENCE_SET : "default lists"
  TEMPLATE_VERSION |o--o{ MAPPING_PROFILE : "profiles"
  TEMPLATE_VERSION |o--o{ PROJECT : "template of"
  PROJECT |o--o{ REFERENCE_SET : "own Lists sheet"
  REFERENCE_SET ||--o{ DISCIPLINE : has
  REFERENCE_SET ||--o{ DISCIPLINE_VARIANT : has
  DISCIPLINE ||--o{ DISCIPLINE_VARIANT : "alias of"
  REFERENCE_SET ||--o{ CATEGORY_GROUP : has
  REFERENCE_SET ||--o{ CATEGORY : has
  CATEGORY_GROUP ||--o{ CATEGORY : groups
  DISCIPLINE |o--o{ CATEGORY : "default discipline"
  REFERENCE_SET ||--o{ MATERIAL_ITEM : has
  CATEGORY ||--o{ MATERIAL_ITEM : has
  REFERENCE_SET ||--o{ STATUS_CODE : has
  USER ||--o{ SESSION : has
  USER |o--o{ LOGIN_ATTEMPT : has
  USER ||--o{ PROJECT_MEMBER : "member of"
  PROJECT ||--o{ PROJECT_MEMBER : members
  PROJECT ||--o| PROJECT_IMAGE : photo
  USER ||--o{ PROJECT_IMAGE : uploaded
  PROJECT ||--o{ LOCATION_VALUE : locations
  PROJECT |o--o{ SOURCE_FILE : "log files"
  MAPPING_PROFILE |o--o{ SOURCE_FILE : "parsed with"
  SOURCE_FILE |o--o{ SOURCE_FILE : replaces
  SOURCE_FILE ||--o{ SYNC_RUN : runs
  PROJECT |o--o{ SYNC_RUN : runs
  SYNC_RUN ||--o{ SYNC_HOLD : holds
  SYNC_RUN ||--o{ ROW_WARNING : warnings
  SYNC_RUN ||--o{ SKIPPED_ROW : skipped
  SYNC_RUN ||--o{ REVIEW_ROW : "rows to review"
  SOURCE_FILE ||--o{ REVIEW_ROW : "rows to review"
  PROJECT ||--o{ SUBMITTAL_ROW : rows
  SOURCE_FILE ||--o{ SUBMITTAL_ROW : "read from"
  SUBMITTAL_ROW ||--o{ CORRECTION : corrections
  SUBMITTAL_ROW ||--o{ COMMENT : comments
  SUBMITTAL_ROW ||--o{ ATTACHMENT : attachments
  SUBMITTAL_ROW ||--o| REGISTER_ROW : "index keys"
  PROJECT ||--o{ REGISTER_ROW : "register index"
  PROJECT ||--o{ REGISTER_LOG : "index stamp, KPI digest"
  PROJECT ||--o{ MONTH_SNAPSHOT : "closed months"
  MONTH_SNAPSHOT ||--o{ MONTH_SNAPSHOT_ROW : "frozen L rows"
  PROJECT |o--o{ ISSUE : "legacy link"
  PROJECT |o--o{ LESSON : "legacy link"
  USER ||--o{ LESSON : author
```
`AUDIT_LOG` (append-only, `project_id` / `actor_id` without foreign keys so entries survive a purge) and
`INTEGRATION_STATE` (Graph delta links, the encrypted delegated refresh token) stand alone. `app_private.principals`
(id, role, active), a trigger-maintained copy of `users` used by the row-level-security helpers, is outside Prisma.

## 2. Identity, projects and configuration
```mermaid
erDiagram
  USER {
    uuid id PK
    string email UK "lower-case"
    string name
    UserRole role "ADMIN TECHNICAL_MANAGER ENGINEER VIEWER"
    UserStatus status "ACTIVE DISABLED"
    string password_hash "argon2id"
    boolean must_change_password
    int failed_login_count
    timestamptz locked_until
  }
  SESSION {
    uuid id PK
    uuid user_id FK
    string token_hash UK "SHA-256 of the cookie token"
    timestamptz last_seen_at
    timestamptz expires_at
    timestamptz revoked_at
  }
  LOGIN_ATTEMPT {
    uuid id PK
    string email
    uuid user_id FK "null when unknown"
    boolean succeeded
    string ip
  }
  PROJECT {
    uuid id PK
    string code UK "cell C4, case-insensitive"
    string name
    int review_days_rev0 "cell I4"
    int review_days_resubmission "cell I5"
    ProjectStatus status "PENDING ACTIVE ARCHIVED"
    decimal rejection_target "default 0.10"
    uuid template_version_id FK
  }
  PROJECT_MEMBER {
    uuid id PK
    uuid project_id FK
    uuid user_id FK
  }
  PROJECT_IMAGE {
    uuid id PK
    uuid project_id FK, UK
    string banner_key "StoragePort key"
    string thumbnail_key "StoragePort key"
    int version "bumped by trigger"
  }
  LOCATION_VALUE {
    uuid id PK
    uuid project_id FK
    smallint line "1 to 3"
    string value
  }
  TEMPLATE_VERSION {
    uuid id PK
    string code UK "e.g. unified-v1"
  }
  REFERENCE_SET {
    uuid id PK
    uuid template_version_id FK
    uuid project_id FK "null for template defaults"
    string scope_key "TEMPLATE or project id"
  }
  DISCIPLINE {
    uuid id PK
    uuid reference_set_id FK
    string code
    boolean is_fallback "OT"
  }
  DISCIPLINE_VARIANT {
    uuid id PK
    uuid discipline_id FK
    string code_key "normalised"
  }
  CATEGORY_GROUP {
    uuid id PK
    uuid reference_set_id FK
    string code
    string name
  }
  CATEGORY {
    uuid id PK
    uuid group_id FK
    uuid default_discipline_id FK
    string seq_code
    string name
  }
  MATERIAL_ITEM {
    uuid id PK
    uuid category_id FK
    string name
  }
  STATUS_CODE {
    uuid id PK
    uuid reference_set_id FK
    string code "A B C D E TR UR NS"
    StatusGroup category "KPI bucket"
  }
  MAPPING_PROFILE {
    uuid id PK
    string code UK
    MappingKind kind "UNIFIED LEGACY"
    LogType log_type
    string project_code "legacy only"
    json definition "headers, aliases, value maps"
  }
  USER ||--o{ SESSION : has
  USER |o--o{ LOGIN_ATTEMPT : has
  USER ||--o{ PROJECT_MEMBER : "member of"
  PROJECT ||--o{ PROJECT_MEMBER : members
  PROJECT ||--o| PROJECT_IMAGE : photo
  PROJECT ||--o{ LOCATION_VALUE : locations
  TEMPLATE_VERSION |o--o{ PROJECT : "template of"
  TEMPLATE_VERSION ||--o{ REFERENCE_SET : lists
  PROJECT |o--o{ REFERENCE_SET : "own lists"
  REFERENCE_SET ||--o{ DISCIPLINE : has
  DISCIPLINE ||--o{ DISCIPLINE_VARIANT : "alias of"
  REFERENCE_SET ||--o{ CATEGORY_GROUP : has
  CATEGORY_GROUP ||--o{ CATEGORY : groups
  CATEGORY ||--o{ MATERIAL_ITEM : has
  REFERENCE_SET ||--o{ STATUS_CODE : has
  TEMPLATE_VERSION |o--o{ MAPPING_PROFILE : profiles
```
- A project is created by an admin (active), by a SharePoint file with a new Project Code (active, no members yet, D70) or by
  another user's upload of one (**pending**, admins only, until an admin approves it). The code is unique case-insensitively.
- A reference set is either the template version's defaults (`scope_key = 'TEMPLATE'`) or a project's own `Lists`
  sheet; the project's set wins (`v_project_status_codes`).
- Locations exist only for the SD template (SD and AB logs, three lines); the MS log has none (CHECK
  `submittal_rows_ms_has_no_location`).

## 3. Sync and log data
```mermaid
erDiagram
  SOURCE_FILE {
    uuid id PK
    uuid project_id FK "null until C4 is resolved"
    LogType log_type "SD MS AB"
    RowSource source "UNIFIED LEGACY"
    SourceFileOrigin origin "SHAREPOINT UPLOAD LEGACY_UPLOAD"
    string sharepoint_item_id
    string e_tag
    timestamptz last_modified_at "shown next to Overdue"
    string content_sha256
    string storage_key
    SourceFileStatus status "PENDING ACTIVE REJECTED SUPERSEDED MISSING"
    uuid replaces_file_id FK
  }
  SYNC_RUN {
    uuid id PK
    uuid file_id FK
    uuid project_id FK
    SyncTrigger trigger "SCHEDULE MANUAL UPLOAD"
    SyncRunStatus status "RUNNING ... NEEDS_CONFIRMATION ..."
    json counts
    json reject_reason
  }
  SYNC_HOLD {
    uuid id PK
    uuid sync_run_id FK
    string code "MANY_ROWS_REMOVED, LEGACY_SWITCH, ..."
    HoldDecision decision "PENDING CONFIRMED REJECTED"
  }
  ROW_WARNING {
    uuid id PK
    uuid sync_run_id FK
    int row_number
    string code
  }
  SKIPPED_ROW {
    uuid id PK
    uuid sync_run_id FK
    int row_number
    string reason
  }
  REVIEW_ROW {
    uuid id PK
    uuid sync_run_id FK
    uuid file_id FK
    string ref
    string_array missing
    ReviewDecision decision "PENDING ACCEPTED REJECTED"
  }
  SUBMITTAL_ROW {
    uuid id PK
    uuid project_id FK
    LogType log_type
    RowSource source
    uuid source_file_id FK
    string row_key UK "unique per project"
    string submittal_ref
    int rev
    date date_submitted
    date date_returned
    string consultant_code "as read"
    int overdue_days "as read from Excel"
    OverdueSource overdue_source "EXCEL CALCULATED"
    json overrides "open corrections"
    RevisionState revision_state "read model L S X"
    string status "read model"
    string discipline "read model"
    timestamptz removed_at "soft removal"
    timestamptz retired_at "legacy history"
  }
  CORRECTION {
    uuid id PK
    uuid submittal_id FK
    string field "input column"
    json excel_value
    json corrected_value
    string reason "required"
    CorrectionStatus status "ACTIVE CONFLICT RESOLVED WITHDRAWN"
  }
  COMMENT {
    uuid id PK
    uuid submittal_id FK
    uuid author_id
    string body
  }
  ATTACHMENT {
    uuid id PK
    uuid submittal_id FK
    string storage_key
    int size_bytes
  }
  REGISTER_ROW {
    uuid id PK "FK submittal_rows, cascade"
    uuid project_id FK
    text log_type "SD MS AB (CHECK)"
    RevisionState revision_state
    boolean removed
    boolean retired
    string status "exact filter"
    string ref_key "whole Ref."
    string_array subcontractor_keys
    string_array search_values "lower-cased in TS"
    string submittal_ref_sort "sort key, COLLATE C"
    int overdue_age_days
    string content_hash
  }
  REGISTER_LOG {
    uuid project_id PK
    LogType log_type PK
    bigint log_version "stamp, 0 = none"
    string settings_hash "stamp"
    date business_day "stamp"
    int rules_revision "stamp"
    json filter_values
    json kpi_digest "ADR-0030, null until built"
    int digest_revision
  }
  SOURCE_FILE ||--o{ SYNC_RUN : runs
  SOURCE_FILE |o--o{ SOURCE_FILE : replaces
  SYNC_RUN ||--o{ SYNC_HOLD : holds
  SYNC_RUN ||--o{ ROW_WARNING : warnings
  SYNC_RUN ||--o{ SKIPPED_ROW : skipped
  SYNC_RUN ||--o{ REVIEW_ROW : "rows to review"
  SOURCE_FILE ||--o{ SUBMITTAL_ROW : "read from"
  SUBMITTAL_ROW ||--o{ CORRECTION : corrections
  SUBMITTAL_ROW ||--o{ COMMENT : comments
  SUBMITTAL_ROW ||--o{ ATTACHMENT : attachments
  SUBMITTAL_ROW ||--o| REGISTER_ROW : "index keys"
```
- **One Excel row = one `submittal_rows` row** (one revision of one Submittal Ref. No.), all log types in one table. The
  idempotent upsert key is `row_key`, built by `packages/domain` (`rowKeyOf` / `assignRowKeys`): log type, source (+ file
  for legacy rows), Ref., Rev., and for duplicates the date and position (warning `DUPLICATE_REF_REV`).
- The stored input columns are the values **as read from Excel**. `overrides` is the denormalised copy of the open
  (ACTIVE / CONFLICT) corrections; `corrections` remains the audit record (at most one open correction per row + field,
  partial unique index `corrections_one_open_per_field`; reason required by CHECK).
- `revision_state`, `status`, `discipline` and `group_name` are a **read model** rebuilt from the effective values on
  every sync and correction, for filters and indexes. Values that depend on today (due date status, days under review,
  submission delay) are computed at query time by `packages/domain`; the register index stores them for one business
  day (section 5.1).
- Rows that disappear from the file get `removed_at`; legacy rows replaced by the unified file get `retired_at`. A sync
  never hard-deletes a row.
- At most one ACTIVE unified file per project + log type (`source_files_one_active_unified`) and one RUNNING run per file
  (`sync_runs_one_running_per_file`).

## 4. Reporting, company-wide data and audit
```mermaid
erDiagram
  MONTH_SNAPSHOT {
    uuid id PK
    uuid project_id FK
    LogType log_type
    string month "YYYY-MM"
    int version "1..n per project, log type, month"
    SnapshotTrigger trigger "CLOSE RECLOSE"
    string reason "required for RECLOSE"
    uuid closed_by
    date report_date
    json kpis
    json breakdowns
    json monthly_progress
    json source_files "eTag and last-saved time"
  }
  MONTH_SNAPSHOT_ROW {
    uuid id PK
    uuid snapshot_id FK
    uuid submittal_id "traceability"
    int seq
    string submittal_ref
    int rev
    json data "full row with Excel values of corrected fields"
  }
  ISSUE {
    uuid id PK
    uuid project_id FK "hidden legacy link, null for new"
    IssueType type "CONCERN IMPACT"
    IssueStatus status "OPEN CLOSED REOPENED"
    string title
    date target_date
  }
  LESSON {
    uuid id PK
    uuid project_id FK "hidden legacy link"
    uuid author_id FK
    string title
    date date
    LessonStatus status "DRAFT IN_REVIEW CHANGES_REQUESTED APPROVED"
    uuid reviewed_by FK
    LessonChangeStatus change_status "pending change, or null"
    uuid change_by FK
  }
  AUDIT_LOG {
    uuid id PK
    uuid project_id
    uuid actor_id
    string action "e.g. correction.created"
    string entity_type
    json before
    json after
    string reason
  }
  INTEGRATION_STATE {
    string key PK
    string value "opaque, secrets encrypted by the app"
  }
  MONTH_SNAPSHOT ||--o{ MONTH_SNAPSHOT_ROW : "frozen L rows"
```
- Snapshots are **append-only**: triggers refuse UPDATE, and DELETE is possible only through the admin-checked purge
  functions. A re-close inserts version n + 1 (ADR-0010).
- Issues and lessons are company-wide (ADR-0017); `project_id` is kept only as a hidden link of older entries.
- A lesson carries its review (ADR-0022): `status`, `review_note`, `reviewed_by`, and the pending change of an approved
  lesson in the `change_*` columns (set together or all empty).
- `audit_log` is append-only for everyone (trigger, and no UPDATE / DELETE grant for the runtime).

## 5. Views and read models
| Object | Kind | Content |
|---|---|---|
| `v_project_status_codes` | view | the status codes and KPI bucket that apply to each project (the project's own set, else the template's) |
| `v_submittal_effective` | view | live rows (not removed, not retired) with every KPI / filter column replaced by its corrected value when an override exists; flag `corrected_in_app` |
| `kpi_latest_counts` | table | counts of latest (`L`) rows per project, log type, discipline, group, subcontractor and status (rows, overdue rows, rows awaiting return); no rates |
| `v_kpi_latest` | `security_invoker` view | the counts with the KPI bucket of each status, read under the policies of the table |
| `refresh_log_kpis(project, log type)` | SECURITY DEFINER function | counts one log again, in the transaction that changed it (sync, correction, reclassification) |
| `refresh_kpi_views()` | SECURITY DEFINER function | counts every log again; only after a restore or an anonymised copy |
| `log_versions` | table | a number per project and log type that six statement triggers on `submittal_rows` and `corrections` change with every write; taken from a sequence, never used twice (ADR-0020) |
| `register_rows` | table | the register index: per `submittal_rows` row (same id, deleted with it), what the register filters and sorts by, written by the application (ADR-0029) |
| `register_logs` | table | per project and log type: the stamp the index was built for, the filter option values and the KPI digest (ADR-0029, ADR-0030) |

The views hold **counts only**. Every rate (approval rate, rejection rate, cumulative approval %) is computed in
`packages/domain` (CONTRIBUTING.md §4.6). Dashboards and the register compute from the effective rows with
`packages/domain`; the counts feed the project-list figures. The API keeps the evaluated rows of a log in memory and
checks its version (`log_versions`), the project settings and the business day on every request (ADR-0020, amendment A1).

### 5.1 Register index and KPI digest (ADR-0029, ADR-0030)
The register (project and portfolio), its filter options and its Excel export are filtered, sorted, counted and paged in
SQL over `register_rows`; only the rows of the page (with the other rows of their Refs) are evaluated in the API. The
unfiltered portfolio KPIs and subcontractor pages read the stored digest of each log. Every value is computed by
`packages/domain` and only stored here: SQL compares, it never derives a value.

| Table | Columns |
|---|---|
| `register_rows` | `id` (FK `submittal_rows`, ON DELETE CASCADE), `project_id`, `log_type` (TEXT with a CHECK on the enum's values: text `=` is LEAKPROOF, so an index condition under RLS); lifecycle `removed`, `retired`, `revision_state`; `status` (exact filter); filter keys `ref_key`, `discipline_key`, `category_key`, `group_key`, `subcontractor_keys[]`, `location1_key` .. `location3_key` (NULL for MS); dates `range_date`, `planned_submission_date`, `date_submitted`, `date_returned`, `due_date`; numbers `rev`, `days_under_review`, `submission_delay_days`, `overdue_days`, `overdue_age_days`; flags `late_vs_plan`, `rejected_twice`, `look_ahead[]`; `search_values[]` (lower-cased in TypeScript, searched with `strpos`); sort keys `submittal_ref_sort`, `discipline_sort`, `category_sort`, `group_sort`, `subcontractor_sort`, `status_sort`; `content_hash` (only changed rows are written). Indexes: `(project_id, log_type, ref_key)`; partial `(log_type, submittal_ref_sort COLLATE "C", rev, id) INCLUDE (project_id) WHERE revision_state = 'L' AND NOT removed AND NOT retired` (page 1 in the default order, the count of the latest live rows; ADR-0029 WP-D3) |
| `register_logs` | PK `(project_id, log_type)`, FK `projects` (CASCADE); stamp `log_version` (0 = no `log_versions` row), `settings_hash`, `business_day`, `rules_revision`; `filter_values` jsonb (option values of the live rows in first-seen order); `row_count`, `rebuilt_at`; `kpi_digest` jsonb (opaque value of `digestOf`, NULL until built) and `digest_revision` (0 = never built) |

- **Freshness.** A log is fresh when its stamp equals the current version, settings hash, business day and rules
  revision (for the digest also `digest_revision` and a stored digest). Every writing transaction rebuilds its log; a
  worker job (every 10 minutes and at start-up) and a guard before each read rebuild stale logs. A missed write path
  costs one rebuild, never a wrong answer. No backfill in SQL: empty tables are stale.
- **Text order.** The `*_sort` columns hold keys built by `sortKeyOf` in `packages/domain`, ordered with
  `COLLATE "C"` (code point order) written in every ORDER BY, as `compareSortKeys` does in code. No ICU collation:
  PostgreSQL's and Node's ICU versions order some text differently (ADR-0029 R1). A NULL key is empty and goes last in
  both directions; equal keys mean equal text, and no sort column is unique, so Ref., Rev. and id break ties.
- SQL: `apps/api/src/database/queries/register-index.queries.ts` (stamps, hashes, batch upsert, digests) and
  `register-read.queries.ts` (count + page ids in one statement, all ids for the export, the ids of whole Refs).

## 6. Row-level security
Every table in `public` has **ENABLE + FORCE ROW LEVEL SECURITY** (ADR-0019 and amendment A1). The database, not only the
API, decides which rows a caller sees.

### 6.1 Database roles
| Role | Login | Rights | Used by |
|---|---|---|---|
| server admin | yes | creates the roles below (`docs/ops/db-roles.sql`); removed from the platform after go-live | `db-roles` job (go-live, password rotation) |
| `innovo_migrator` | yes, limit 5 | owns every object (public and the pg-boss schema), DDL; SECURITY DEFINER functions run as this owner | `migrate` job, seed, first-admin CLI |
| `innovo_app` | no (group) | SELECT / INSERT / UPDATE / DELETE on data tables; SELECT / INSERT on `audit_log`; no DELETE on corrections and snapshots; the `v_*` views; EXECUTE on the helper and purge functions; DML on the job schema. No DDL, TRUNCATE, ownership, TEMPORARY, `_prisma_migrations` or direct materialized-view access | — |
| `innovo_api` | yes, limit 120 | member of `innovo_app` | api containers |
| `innovo_worker` | yes, limit 40 | member of `innovo_app`; the only runtime login that may act as SYSTEM | worker container |

None of them has SUPERUSER, CREATEDB, CREATEROLE, REPLICATION or BYPASSRLS. No person receives the api or worker
credentials; a break-glass personal login (member of neither `innovo_app` nor `innovo_migrator`) sees no rows.

### 6.2 Actor context
```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant G as Auth guard (api)
  participant C as actorContext (AsyncLocalStorage)
  participant T as TransactionRunner / scoped Prisma client
  participant P as PostgreSQL
  B->>G: request with session cookie
  Note over C: request starts as AUTH
  G->>P: app_session_by_token_hash(hash) (SECURITY DEFINER)
  P-->>G: session + user id + role
  G->>C: bindUser(userId, role)
  T->>P: BEGIN, then SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)
  T->>P: the use case's statements
  P-->>T: only rows the policies allow
  T->>P: COMMIT (settings end with the transaction)
```
- The settings are **transaction-local** and bound parameters. Every interactive transaction sets them as its first
  statement; every standalone Prisma operation is wrapped in a batch transaction `[set_config, operation]`, so batched
  queries of different users never share settings.
- Contexts: a signed-in user (`ADMIN`, `TECHNICAL_MANAGER`, `ENGINEER`, `VIEWER`), `AUTH` (unauthenticated routes:
  identity tables only, never project data) and `SYSTEM` (worker jobs and the migrator). No context means
  `app.user_role = ''` and **no rows** (fail closed).
- `app_user_id()` / `app_user_role()` honour the settings only when the connected login is a member of `innovo_app` or
  `innovo_migrator`. `SYSTEM` is honoured only for the worker and the migrator; the api login gets no rows as SYSTEM.
- A user's role is **never** taken from a setting: `app_principal_role()` looks `app.user_id` up in
  `app_private.principals` (a trigger-maintained copy of `users`). `app_is_privileged()` = SYSTEM or an active ADMIN;
  `app_is_signed_in()` = an active user; a disabled user sees nothing.
- Policies call the helpers as `(SELECT f())`, so each is evaluated once per statement.

### 6.3 Policies
| Tables | Read | Write |
|---|---|---|
| `submittal_rows`, `corrections`, `comments`, `attachments`, `location_values`, `project_images`, `month_snapshots` | privileged, or member of the ACTIVE project | same (members' uploads update their project's file header and Lists; trigger `projects_guard_privileged_columns` keeps code, status, rejection target and approval to admins) |
| `source_files`, `sync_runs` | privileged, member, or the uploader while the Project Code is unresolved | same |
| `sync_holds`, `row_warnings`, `skipped_rows`, `review_rows`, `month_snapshot_rows` | follow their parent row | follow their parent row |
| `projects` | privileged or active member | privileged |
| `project_members` | own rows, privileged | privileged |
| reference lists, `mapping_profiles` | template lists: signed-in users; a project's own set: its members | privileged |
| `issues`, `lessons` | every signed-in user | every signed-in user (permissions checked by the API) |
| `subcontractor_aliases` | every signed-in user (their figures depend on it) | privileged: INSERT and DELETE, no UPDATE; a trigger keeps merges one step deep |
| `users` | signed-in users and `AUTH` (find by e-mail) | own row; role, status and e-mail only by ADMIN / SYSTEM (trigger); `AUTH` only the lockout columns |
| `sessions` | own rows, privileged (the guard uses `app_session_by_token_hash()`) | own rows |
| `login_attempts` | `AUTH`, privileged | `AUTH`, privileged |
| `audit_log` | privileged, own entries, entries of your projects | INSERT as yourself; no UPDATE / DELETE |
| `integration_state` | privileged | privileged |
| `upload_notes` | the uploader named in the note, ADMIN, SYSTEM | same |
| `log_versions`, `kpi_latest_counts` | privileged, or member of the ACTIVE project | none for the runtime (owner triggers and functions only) |
| `register_rows`, `register_logs` | privileged, or member of the ACTIVE project | same (the application writes them: a sync as SYSTEM, a correction as the Technical Manager, the read guard as the reader; no TRUNCATE) |

Foreign-key checks bypass RLS (a PostgreSQL rule), so referential integrity works across policies. DELETE on
corrections and snapshots is possible only inside `app_purge_file_corrections()`, `app_purge_project_corrections()` and
`app_purge_project_snapshots()` (SECURITY DEFINER, each checks `app_is_privileged()`). Every function in `public` has a
pinned `search_path = public, pg_temp`.

`apps/api/test/db/rls.int.test.ts` fails when a table lacks ENABLE or FORCE, lacks a grant, a function lacks the pinned
`search_path`, or an object is not owned by the migrator. A new table must be added to `app_grant_runtime_privileges()`,
get a policy and call it in its migration; a data migration starts with `SET app.user_role = 'SYSTEM';`.

## 7. Locks and concurrency
| Mechanism | Scope | Purpose |
|---|---|---|
| Advisory lock `sync:<projectId>:<logType>` (`pg_advisory_xact_lock(hashtextextended(name, 0))`) | one log of one project | Every sync and every Technical Manager correction (create, withdraw, resolve) of that log takes it as the **first** statement of its transaction, before any row lock: they run one after the other, without lost conflicts or deadlocks. A manual sync uses the non-blocking variant and answers `SYNC_IN_PROGRESS`; a correction waits at most 10 s, then answers 409 `SYNC_IN_PROGRESS`. Transaction-scoped, released at COMMIT / ROLLBACK, re-entrant. One definition: `apps/api/src/database/queries/log-lock.queries.ts`. |
| Same log lock, register index | one log of one project | A rebuild of a log's register index and KPI digest (worker job, read guard, CLI) takes the log lock first; the guard waits a bounded time and checks the stamp again after the lock, as a sync or another request may have rebuilt it. Inside a sync or a correction the rebuild runs in that transaction, under the lock already held. |
| Advisory lock `lists:<projectId>` | a project's shared Lists | SD, MS and AB syncs hold different log locks but rewrite the same project Lists; this second lock serialises that rewrite. Always taken **after** the log lock, so the two cannot deadlock. |
| Partial unique index `sync_runs_one_running_per_file` | one source file | at most one RUNNING sync run per file |
| pg-boss `one-active` + key `sourceFileId` | job queue | one `importing.sync-file` job at a time per file |
| `INSERT … ON CONFLICT DO NOTHING` then read | first-use rows | template versions, mapping profiles, pending projects and reference sets created by concurrent first imports never collide |

Isolation level is PostgreSQL's default READ COMMITTED; correctness under concurrency comes from the locks above and the
database constraints, and is tested with forced interleavings in `apps/api/test/dbtests/` (see
[docs/testing/database/report.md](../testing/database/report.md)).
