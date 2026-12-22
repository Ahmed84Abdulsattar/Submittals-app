# ADR-0032: Table ownership — one owner module per table, cross-module reads listed with a reason
- Status: Accepted
- Date: 2026-12-21
- Deciders: Architect; database engineer (schema); engineering team
- Extends: ADR-0014 §5 (boundaries enforced in CI), ADR-0019 (row-level security), docs/02 §3

## Context
The module boundaries of docs/02 §3 are enforced on **imports** (`apps/api/arch-rules.cjs`, dependency-cruiser): a module
reaches another only through its `index.ts`. They were not enforced on **data**. Every module's `infrastructure/` gets the
same Prisma client, so a repository can read or write any table, and dependency-cruiser cannot see it. A scan of the code
on 21 Dec 2026 found sixteen such direct accesses (the list in `CROSS_MODULE_ACCESS`, below), for example:
- `projects` reads `source_files` and `sync_runs` (importing), `v_kpi_latest` (submittals) and `subcontractor_aliases`;
- `submittals` reads `source_files` and `users`, and deletes `attachments` rows in a purge;
- `importing` keeps its pending uploads in `integration_state`, the key-value table of `integrations/sharepoint`;
- `src/database/queries` holds the SQL of several modules in a folder no module owns.

So the claim of docs/02 ("a module can be extracted into its own service later without rewrites") was not true for the
data, and nothing stopped the coupling from growing.

## Options considered
1. **Document the owners only** (a table in docs/02). Cheap, but goes stale on the first new repository; nobody notices.
2. **Separate PostgreSQL schemas per module, with grants per module.** The database would enforce it, but every module
   runs as the same login (`innovo_api` / `innovo_worker`, ADR-0019), so grants cannot tell modules apart without a
   login per module; also a large migration of every table, risky before release.
3. **An ownership map plus a test that scans the code** (chosen). One owner per table as data; a unit test reads every
   module's `infrastructure/` and the query functions it calls, and fails on an access that is neither the owner's nor
   on an explicit allow-list with a reason. No runtime cost, no schema change, runs in the unit test job.

## Decision
1. **One owner module per table, view and SQL function** the application names: `TABLE_OWNERS` in
   `apps/api/test/architecture/table-ownership.ts`. The owner is the module that holds the business meaning (docs/02 §3,
   "Owns"). Highlights: `project_members` belongs to `identity` (who may see which project); the per-project code lists
   (`disciplines`, `categories`, `material_items`, `status_codes`, `location_values`, …) to `projects`; the read models
   written with the rows (`register_rows`, `register_logs`, `log_versions`, `kpi_latest_counts`, `v_kpi_latest`) to
   `submittals`; `integration_state` to `integrations/sharepoint`.
2. **One platform table:** `audit_log` is owned by `platform`, not by a module. Every module appends the entries of its
   own actions through the `AUDIT_TRAIL` port (`src/platform/persistence`, ADR-0014 A5); its one adapter,
   `src/database/prisma-persistence.ts`, and the seed CLI that creates or resets the first administrator
   (`src/database/seed/admin-*.ts`) are the only files outside the modules that may name it (`PLATFORM_WRITERS`).
   Nobody updates or deletes its rows (append-only). One module still writes it directly and is listed: the nightly
   file-history prune of `importing` (its entry and its deletes share one locked transaction; to move onto the port).
3. **Cross-module accesses are listed**, each with `read` or `write` and a reason, in `CROSS_MODULE_ACCESS`: sixteen
   **direct** accesses (delegate calls and raw SQL). Reads through a Prisma relation (`include`, `select`, a nested
   `where`) are not counted, because the scan does not see them; the three known ones are:
   - `importing` → `projects`: `importing/infrastructure/prisma-file-catalog.ts` and `prisma-review-rows.ts` include the
     code and name of a file's project;
   - `subcontractors` → `users`: `subcontractors/infrastructure/prisma-subcontractor-merge.repository.ts` (who merged);
   - `identity` → `projects`: `identity/infrastructure/prisma-project-memberships.ts` (the project codes of a
     membership, and the filter on active projects).
   They follow the same rule and move with the direct reads. The
   of 21 Dec 2026 is honest, not desired: it records the reads above (project list figures, user names, the file a row
   came from) and four writes (`projects` deletes `project_members` and `submittals` deletes `attachments` in the purge
   transactions of D32 / D34; `importing` writes its upload notes into `integration_state` and the file-history prune's
   entry into `audit_log`).
4. **The test** (`apps/api/test/architecture/table-ownership.test.ts`) fails when:
   - a table of `schema.prisma` has no owner, or a name in the map no longer exists;
   - a file outside `src/modules` names a `platform` table and is not one of its listed writers;
   - a module's `infrastructure/` uses another module's table, view or function without a matching entry (a `write`
     needs a `write` entry);
   - an entry is stale: no longer used, names the owner itself, or says `write` where the code only reads.
   It sees Prisma delegates (`db.sourceFile.findMany(...)`), raw SQL (a known name after `FROM`, `JOIN`, `INTO`,
   `UPDATE`, `TABLE`; `DELETE FROM` counts as a write; SQL keywords are written in capitals) and SQL functions (`refresh_log_kpis(...)`). For
   `src/database/queries`, the tables of each exported query function (plus the file's non-exported helpers) count for
   every module whose `infrastructure/` calls it.
5. **Rules for new code.** A new table gets its owner in the same pull request as its migration. Data of another module
   is read through that module's `index.ts`. A direct read is allowed only for a measured reason (one SQL statement
   instead of N calls on a list page) and needs an entry with that reason, approved by the architect in review. A write
   to another module's table is allowed only inside a purge transaction (D32, D34) or until the planned move below.

## Consequences
+ The coupling is visible and cannot grow silently: a new cross-module read is a reviewed line with a reason.
+ The list is the work plan for extraction: each entry is one read to move behind an `index.ts` or a read model.
+ Runs in the unit tests (no database); fails with the file, the table and its owner.
− A text scan, not a parser. It does not see tables reached through a Prisma relation (`include`, a nested `where`
  such as `{ submittal: { sourceFileId } }`) nor what a view or SQL function reads inside the database; those stay
  with the owner of the view or function. Code outside `src/modules/*/infrastructure` (the composition root, the CLIs,
  `src/database/seed`) is not checked.
− docs/02's "extract a module without rewrites" now reads "after the listed reads are moved" (docs/02 §8, §10).

## Later (not decided here)
- Move the project-list figures (KPI counts, sync state, log types) out of `projects` into a read model that `reporting`
  or `submittals` exposes through its `index.ts`; then the `projects` entries for `source_files`, `sync_runs` and
  `v_kpi_latest` go.
- Give `importing` a table of its own for pending uploads and upload notes (expand migration) instead of
  `integration_state`.
- `src/database/queries`: move each query file next to its owner module's `infrastructure/` once the database layer
  no longer needs to export them.
