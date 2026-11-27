# Database design review

Review scope (test plan): "Database Design — review ER diagrams, schema, normalization, indexing, data integrity, and performance
considerations". Reviewer: architect, 25 Nov 2026, `cf81b2d`. Sources: `apps/api/prisma/schema.prisma`
(31 models, 20 enums), 17 migrations in `apps/api/prisma/migrations/`, `docs/data/database.md`, ADR-0007, ADR-0010,
ADR-0012, ADR-0019. Database test results (integrity, performance, transactions): `docs/testing/database/`.

## 1. ER diagram
`docs/diagrams/er.mmd` (from the Prisma schema; the logical v2 model is `docs/diagrams/11-data-model-v2.mmd`).
Groups:
- **Identity**: `users`, `sessions`, `login_attempts`, `project_members`.
- **Configuration as data**: `template_versions`, `reference_sets` (template defaults or a project's own Lists sheet),
  `disciplines`, `discipline_variants`, `category_groups`, `categories`, `material_items`, `status_codes`,
  `mapping_profiles`, `location_values`.
- **Projects**: `projects`, `project_images`.
- **Sync**: `source_files`, `sync_runs`, `sync_holds`, `row_warnings`, `skipped_rows`, `review_rows`, `integration_state`.
- **Log data**: `submittal_rows`, `corrections`, `comments`, `attachments`.
- **Reporting**: `month_snapshots`, `month_snapshot_rows`, materialized views `mv_kpi_latest`, `mv_kpi_monthly`
  (read through `v_kpi_latest`, `v_kpi_monthly`), view `v_submittal_effective`.
- **Company-wide**: `issues`, `lessons`; **audit**: `audit_log`.

## 2. Normalisation
| Area | Form | Rationale |
|---|---|---|
| Identity, projects, configuration, sync | 3NF: one fact per table, surrogate UUID keys, natural keys as UNIQUE (`users.email`, `projects.code`, `template_versions.code`, `(reference_set_id, code)`) | standard |
| `submittal_rows` | Deliberately wide (one Excel row = one revision; SD/MS/AB columns nullable, 68 fields). Category, discipline, status stored as **text as read**, not FKs | Excel is the master: an unknown value must still load and is warned about, not rejected (`docs/data/database.md` §3.6–3.7) |
| Read-model columns (`revision_state`, `status`, `discipline`, `group_name`) | Derived, stored for filtering / indexes | Written only by the sync / correction use cases from `packages/domain` on effective values (ADR-0009) |
| `submittal_rows.overrides` (jsonb) | Denormalised copy of ACTIVE / CONFLICT `corrections` | Written in the same transaction as the correction; `corrections` stays the audit record (ADR-0012) |
| `month_snapshots` / `month_snapshot_rows` | Copies by design | Frozen month-end figures must not change when live data changes (ADR-0010) |
| `custom_fields` (jsonb) | Unknown extra Excel columns | Kept per row, shown in the register (ADR-0007) |

## 3. Indexing (`docs/data/database.md` §4)
- `submittal_rows` (the only large table): `UNIQUE (project_id, row_key)` (idempotent upsert), revision history
  `(project_id, log_type, submittal_ref, rev)`, one index per register filter (state + status, discipline, group, category,
  subcontractor, location 1–3, the three dates), partial `live_latest` and `live_overdue` (L rows not removed / retired),
  partial `present_in_file`, cross-project `(log_type, subcontractor, project_id)`, GIN `gin_trgm_ops` on `search_text`
  (trigger-maintained) for `ILIKE '%text%'`.
- Others: `sync_runs (file_id, started_at DESC)`, `(project_id, started_at DESC)`; `corrections (project_id, status)`;
  `audit_log (project_id, created_at DESC)`, `(actor_id, created_at DESC)`; `issues (type, status)`; `lessons (date DESC, id)`
  + trigram; every FK column used in joins is indexed.
- Policies call helper functions as `(SELECT f())`, so they are evaluated once per statement (InitPlan).

## 4. Data integrity
| Mechanism | Examples |
|---|---|
| Foreign keys (47) | project data `ON DELETE RESTRICT` (a project is purged only through the admin purge, which deletes children explicitly); run children `CASCADE`; company-wide issues / lessons `SET NULL` |
| CHECK constraints (about 30 named) | `corrections_reason_required`, `submittal_rows_rev_nonneg`, `users_email_lowercase`, `month_snapshots_version_positive`, `attachments_size_range`, `project_images_content_type_webp`, `submittal_rows_ms_has_no_location`, `submittal_rows_retired_is_legacy`, `overdue_source` consistency |
| Partial unique indexes | `corrections_one_open_per_field`, `source_files_one_active_unified` (one unified file per project + log type), `sync_runs_one_running_per_file`, `source_files_sharepoint_item_active_key`, `disciplines_one_fallback_key` |
| Triggers | append-only `audit_log`, `month_snapshots`, `month_snapshot_rows`; `corrections` no DELETE outside the admin-checked purge functions; `projects_guard_privileged_columns`, `users_guard_privileged_columns`; `search_text` maintenance; discipline variant checks |
| Transactions | a sync applies diff + upsert + reconcile corrections + sync run in one transaction (`TransactionRunner`); `sync_runs_one_running_per_file` + pg-boss `one-active` key prevent concurrent syncs of a file |
| Soft delete | rows removed from a file get `removed_at`; legacy rows `retired_at`; nothing is hard-deleted by a sync |

## 5. Security in the database (D59, ADR-0019)
Least-privilege logins (`innovo_migrator` DDL; `innovo_api` / `innovo_worker` DML only via group `innovo_app`; no
SUPERUSER / BYPASSRLS), ENABLE + FORCE RLS on every table, policies by project membership, admin from
`app_private.principals`, SECURITY DEFINER functions with pinned `search_path`. Schema test
`apps/api/test/db/rls.int.test.ts` fails if a table lacks RLS, FORCE, a grant, or a function lacks the pinned path. Detail:
`auth-review.md` §5.

## 6. Performance considerations
- Expected volume: about 2,500 rows on the owner's data today (D52); `docs/data/database.md` sizes for 50,000 rows per
  project + log type.
- KPI figures for lists come from materialized views refreshed after each sync (`refresh_kpi_views()`, SECURITY DEFINER);
  dashboards compute from effective rows with `packages/domain` (one project + log type at a time).
- RLS overhead measured (`docs/data/database.md` §9): +3.15 ms per standalone operation, +0.65 ms per interactive
  transaction on the laptop; expected about +1.5 ms per standalone query on Azure. Read-heavy use cases can group reads in
  one transaction.
- Connection limits (`docs/ops/db-roles.sql`): `innovo_api` 120, `innovo_worker` 40, `innovo_migrator` 5 (Prisma pool 10 +
  pg-boss 10 per replica, 3 api replicas — the default max is 2 since D66, so the budget has spare room — doubled during a rollout overlap); within the Burstable B2s server limit.
- Load and query timings: `docs/testing/performance/` (performance testing) and `docs/testing/database/` (database testing).

## 7. Migrations
Prisma migrate only, never edit an applied migration (CONTRIBUTING.md §5), forward-only and backward compatible with the
previous release (expand / contract, ADR-0018 §5) because a rollback only swaps images. Data migrations under RLS start with
`SET app.user_role = 'SYSTEM'` (ADR-0019 §1). The migrate job runs as `innovo_migrator` before any app revision changes.

## 8. Findings
| # | Severity | Finding | Recommendation |
|---|---|---|---|
| D1 | Low — **measured 26 Nov** | `docs/data/database.md` §4: "EXPLAIN ANALYZE on 50,000 generated rows: not yet measured". | database testing measured 96,000 rows under RLS: statements 0.1–6.4 ms with indexes, except "logs with rows" (R-DB4); portfolio endpoints slow by access pattern (R-PERF1); 15 of 21 secondary indexes unused (R-DB3). `docs/testing/database/report.md` §1. |
| D2 | Low | `users.password_hash` sits in the readable user directory (ADR-0019 A1). | Expand / contract to `user_credentials`. Risk R8. |
| D3 | Info | Filters on a **corrected** value of a column cannot use that column's index (corrections live in `overrides`). | Acceptable: a scan inside one project + log type (`docs/data/database.md` §3.4). |
| D4 | Info | Text-as-read for codes means typos create new filter values. | By design (Excel master); row warnings and canonical discipline variants (ADR-0017) limit it. |

Result: the schema is normalised where the app owns the data and intentionally denormalised where it mirrors Excel or
freezes history; integrity is enforced in the database (FKs, CHECKs, partial unique indexes, triggers, RLS).
