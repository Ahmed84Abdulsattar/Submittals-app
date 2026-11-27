# Database testing and backup / disaster-recovery testing (test plan; D63, D64)

Author: database engineering, 26 Nov 2026. Environment "laptop": Windows 11, PostgreSQL 16.15 (embedded-postgres, initdb UTF8 / locale C), pg_dump / pg_restore / psql 16.15. The app's production roles are used (ADR-0019): migrations run as the non-superuser migrator, and the app runs on the restricted runtime login with row-level security ON. "Run on Azure" marks what needs the real Azure Database for PostgreSQL Flexible Server.

## 0. Summary

| Test | Applicable | Result |
|---|---|---|
| Database Testing: data integrity | Yes | **Pass**: 21/21 tests. Every FK (45), CHECK (30), unique index (25) and trigger (13) is attacked from the catalog, plus the business rules after real syncs. |
| Database Testing: transaction consistency | Yes | **Pass after fix**: 18/18. Two app defects found (C1 lost conflict, C2 deadlock between a Technical Manager correction and a sync); fixed by the backend on 26 Nov; regression tests green. |
| Database Testing: performance | Yes | **Concern** (no blocker): after the I1/P1 fixes the portfolio calls send 20 statements instead of 923 and spend 0.84 s instead of 7.6 s in the database; they still take 1.3–1.5 s at 40 projects because every row moves into the API. A re-import commit took 3.8 s (867 single-row updates and the KPI view refresh); after the 26 Nov set-based update it takes 1.7 s, mostly the KPI view refresh. 15 of 21 secondary indexes are unused. |
| Backup & DR: backup / restore | Partly (local) | **Pass after fix**: the nightly backup restores into a new database with identical data, policies, RLS, grants and functions, and the app logins work (11/11). Local RTO 37 s for a 154 MB database. Three defects in the restore path (R1–R3) found and fixed on 26 Nov. |
| Backup & DR: PITR, geo-restore, failover (D64) | Yes | **Run on Azure**: procedures with az commands in section 2.4; verify.mjs compares the restored server with its source. No HA: failover = restore to a new server (D64). |

Test totals on the laptop: 47 database tests, 46 pass. The one failing check is the performance budget of statement I1, kept failing on purpose as evidence (gated with DBT_PERF=1, not part of CI). Backup drill: 0 differences, 10/10 app checks.

## 1. Database testing

### 1.1 How

All tests are in `apps/api/test/dbtests/` (integration, real PostgreSQL 16, one throw-away database per file). Run each with
`pnpm --filter @innovo/api exec vitest run --config vitest.int.config.ts test/dbtests/<file>`.
- `world.ts`: one row in every table (32), inserted with fixed ids, so the catalog-driven tests can attack every constraint against real rows.
- `integrity-probes.ts`: one violating statement per CHECK and per unique index.
- `import-support.ts`: real import path (HTTP upload, then importer, then sync transaction); `REVISION_RULE_VIOLATIONS` restates the L/S/X rule of packages/domain in SQL and returns the rows whose stored state disagrees (also usable as a production data-quality check).
- `gate.ts` + `locks.ts`: force an interleaving of two app transactions (a test trigger parks the first one on an advisory lock until the second has finished or waits on a row or advisory lock), so concurrency is tested deterministically, not left to chance.
- `volume.sql` / `volume.ts`: the large data set; `sql-capture.ts` / `explain.ts` / `perf-probes.ts`: performance (1.4).
- Also `apps/api/test/db/encoding.int.test.ts` (2/2): the test database is UTF8 / collation C like Azure; text outside WIN1252 (CJK, Arabic, emoji, U+202E) round-trips on the runtime login.

### 1.2 Data integrity: 21/21 pass

| File | Tests | What is proved |
|---|---|---|
| integrity-catalog.int.test.ts | 7/7 | The world fixture has a row in all 32 tables. Every foreign key (45, read from pg_constraint) refuses a missing parent and is validated. ON DELETE of every FK equals schema.prisma (restrict / cascade / set null), RESTRICT parents cannot be deleted while referenced, CASCADE and SET NULL behave (user, project). Every CHECK (30) refuses a violating row with its own name. Every unique index (25: 5 partial, 1 on lower(code)) refuses a duplicate with its own name. No deferrable or NOT VALID constraint. A new constraint without a probe fails the completeness assertions, so the file grows with the schema. |
| integrity-triggers.int.test.ts | 9/9 | The catalog has exactly the 13 tested triggers, all enabled. audit_log: no UPDATE / DELETE / TRUNCATE for the superuser (trigger, 23001), the owner (no policy) or the runtime (no privilege, 42501); INSERT only as yourself. Month snapshots: no UPDATE for anyone, DELETE only through the owner's purge functions. Corrections: status changes yes, deletes no. Search-text triggers keep the trigram columns in step. The project image version bumps only on a new photo. Guard triggers: a member cannot change project status / code / rejection target, nor a user their own role / e-mail / status. The principals copy follows users. Discipline codes and variants never collide. |
| integrity-rules.int.test.ts | 5/5 | After REAL syncs of the MS sample (51 rows) and a second version: L/S/X exactly as the domain rule (0 violations); rows missing from the file kept as soft-removed history; a dropped top revision hands L back; TR becomes X; one ACTIVE unified log per project + log type, the replaced file SUPERSEDED (not deleted); the same file again changes nothing (idempotent on (project, row key)); the KPI materialized views equal a fresh aggregation of the effective rows. |

Note: CHECK `month_snapshots_version_positive` can never be the one reported, because `month_snapshots_reclose_needs_reason` refuses every such row first (CHECKs are evaluated in name order). Harmless redundancy, documented in integrity-probes.ts.

### 1.3 Transaction consistency: 18/18 pass (after the C1 / C2 and first-use fixes)

| File | Tests | What is proved |
|---|---|---|
| tx-import.int.test.ts | 6/6 | All-or-nothing import with fault injection: a trigger raises an error in the middle of the row writes, and on the final run record. The whole first import rolls back (0 rows, no ACTIVE file, no SUCCEEDED run); the failure is visible as a FAILED run, written after the rollback in its own transaction; the same upload succeeds once the fault is gone. A fault in a re-import leaves the previous data byte-for-byte unchanged (md5 of all rows incl. computed columns, files, project header). Imports of one project + log are serialised by the transaction-scoped advisory lock: an import waits for it and writes nothing before it has it. 4 racing commits of the same log all apply one after the other and leave exactly one complete version. Two first imports of the same NEW Project Code at once make one project, not two and not a half-written one. |
| tx-month-close.int.test.ts | 2/2 | A month close (ADR-0010) while a re-import is half-written freezes the pre-import rows; the import then commits and the frozen month does not move. Stress: 8 re-closes racing imports that flip between two versions: versions numbered 1..n without gaps, every frozen version consistent with itself (KPI total = frozen rows), never a mix of the two states. |
| tx-correction-sync.int.test.ts | 6/6 | A Technical Manager correction (ADR-0012) and a sync of the same row at the same time, interleavings forced by gate.ts: control (no overlap -> CONFLICT); a correction of another field while the sync holds the row; C1a, C1b, C2 (below); the database rules hold whatever the interleaving (one open correction per field, audit written). |
| tx-first-use.int.test.ts | 4/4 | Rows created on first use, written by imports running at the same time on a fresh database (no template version seeded, as on day one of production). (1) First imports of two new projects (SD, MS) at once: both commit, one template version. (2) Three first MS imports at once: one template version, one mapping profile. (3) The SD and MS first imports of ONE new project at once: one project, one project reference set, the same rows per log as a sequential import, no duplicate categories. (4) Forced with gate.ts: an SD re-sync stopped while it rewrites the project's Lists, the MS re-sync runs meanwhile: both commit. |

Defects found and fixed (app code, no schema change):
- **C1 lost conflict.** A correction read the row without a lock and did not serialise with the sync of its log. When the sync changed the corrected field between the correction's read and its commit, the correction stayed ACTIVE against the old Excel value: no CONFLICT for the TM, KPIs and snapshots counted the stale value, and nothing repaired it later.
- **C2 deadlock.** Replacing (or withdrawing / resolving) an open correction while a sync reconciled it took the correction row and the submittal row in the opposite order to the sync. PostgreSQL aborted one of the two after 1 s (40P01): either the TM's save or the sync run failed (no corruption, the aborted side rolled back).
- **Fix (backend, 26 Nov).** The correction use cases (create, withdraw, resolve) and ApplySync take the sync's advisory lock `sync:<projectId>:<logType>` as the first statement of their transaction, before any row lock. The wait is bounded (10 s, then 409 SYNC_IN_PROGRESS). Name and SQL live in one place: `apps/api/src/database/queries/log-lock.queries.ts` (lockLog / tryLockLog / logLockName, unit test pins the name); importing's PgRunLock and submittals' PgLogLock both use it. The three tests that documented the defects (it.fails) are now plain regression tests and pass. ADR-0012 amendment A1.
- **First-use races (found by the performance test during its concurrent seed, fixed 26 Nov).** Rows the import registers the first time a file names them (template version, mapping profile) were written with Prisma's upsert with an empty update, which reads and then inserts. Two first imports at the same time both inserted, and the second failed with 500 (P2002 on template_versions_code_key; also on mapping_profiles_code_key for parallel first imports of the same log type). The new test reproduced both before the fix (3/3 failing).
  - Fix (app code, no schema change): template version, mapping profile, a PENDING project from an unknown Project Code and the project's reference set are now written with INSERT … ON CONFLICT DO NOTHING (createMany / createManyAndReturn with skipDuplicates) and then read. The second writer waits for the first and finds its row. The previous "catch P2002 and re-read" for the project could not work inside the sync transaction, because the error aborts it.
  - The rewrite of a project's shared Lists by its SD, MS and AB syncs (which hold different log locks) now takes a per-project advisory lock (`lockProjectLists`, apps/api/src/database/queries/log-lock.queries.ts), always after the log lock, so no deadlock. Today an earlier update of the project row already orders them (a forced interleaving without the lock also passes); the lock makes that explicit instead of incidental.
  - The other create-or-update writes were checked and need no change: source files, sync runs and the pending-upload state are written by their own ids; the project image takes a project lock first; the legacy-mapping save is a native ON CONFLICT DO UPDATE; location values and material items already skip duplicates; the admin "create project" path handles a taken code outside its transaction; the reference seed is a one-off CLI.
  - Regression: the projects, importing and database unit tests (158/158) and the importing integration suites (project-lists, import-flow, legacy-switch, sync-acceptance, legacy-generic, as-built) plus tx-import, integrity-rules and rls-http all pass. Also `kpi-queries.int.test.ts` (1/1): the batched KPI read used by the project list equals the per-project reads.

### 1.4 Performance

**Data set** (volume.sql, deterministic): 40 projects x 3 logs (SD, MS, AB) x 800 rows = 96,000 submittal rows (67,200 latest; ~1.4 revisions per Ref.; codes A 30 % B 20 % C 10 % D 5 % E 3 % UR 17 % NS 15 %, 2 % TR), 25 subcontractors, 9 disciplines, 6 groups, 12 categories, 3 location lines, 200 corrections, 400 comments, 80 issues, one closed month per log (67,200 frozen rows). submittal_rows: table 43 MB, indexes 67 MB; database 154 MB. Loaded in 20–26 s, then refresh_kpi_views() and VACUUM ANALYZE.

**Method** (perf-explain.int.test.ts, `DBT_PERF=1`): the hot pages are called through the real API (in-process, runtime login, RLS) as an ADMIN and as an ENGINEER member of 10 projects, warm (second call). Every SQL statement the app sends is captured at the pg driver with its parameters and the RLS session settings of its transaction (sql-capture.ts). Each distinct statement is replayed with `EXPLAIN (ANALYZE, BUFFERS)` on the runtime login with the same settings, in a rolled-back transaction. Then: index usage (pg_stat_user_indexes since pg_stat_reset), the write cost of the indexes, and index variants. Full results: var/dbt/perf-explain.md + .json (every plan).

**Endpoint times (laptop, warm, one request at a time).** "Before" is 26 Nov before the fixes. "After" is with the backend's I1/P1 change: ACTIVE source files for "which logs", reference lists of all projects in one pass, the rows / corrections / files of all projects in one read each, and kpiLatestCountsOfProjects. The quietest of 3 runs, with the range in brackets.

| Page | ADMIN (40 projects) before -> after, ms | statements | ENGINEER (10 projects) before -> after, ms | statements |
|---|---|---|---|---|
| Register, default page (50 rows) | 161 -> 269 (single noisy run; ENGINEER 67) | 26 -> 20 | 83 -> 67 | 27 -> 21 |
| Register, filters + sort / text search | 132 / 120 -> ~130 / ~120 | 26 -> 20 | 87 / 88 -> ~85 | 27 -> 21 |
| Filter options / project KPIs / progress | 100 / 113 / 98 -> 110 / 104 / 83 | 25–27 -> 19–21 | 73 / 87 / 74 -> 70 / 93 / 80 | 26–28 -> 20–22 |
| Project list / portfolio projects | 354 / 398 -> 114 / 120 | 46 -> 6 | 51 / 54 -> 54 / 54 | 18 -> 8 |
| **Portfolio KPIs** | **2,436 -> 1,508** (1,508–2,896) | **923 -> 20** | 499 -> 687 (534–775) | 234 -> 21 |
| Portfolio register | 2,183 -> 1,295 (1,295–2,155) | 923 -> 20 | 610 -> 672 (491–819) | 234 -> 21 |
| Subcontractors | 1,999 -> 1,414 (1,414–1,583) | 923 -> 20 | 661 -> 698 (500–874) | 234 -> 21 |
| Subcontractor page | 2,167 -> 1,469 (1,430–1,810) | 923 -> 20 | 580 -> 665 (509–1,233) | 234 -> 21 |

Per-project pages: 67–130 ms. Filters, sort and search cost the same as the default page because they are evaluated in memory (packages/domain) after the log is loaded. No row-level-security penalty is visible. Run-to-run noise on this shared laptop is up to 2x for the portfolio calls, so read the ranges, not single numbers.

**Statements (EXPLAIN ANALYZE, slowest captured call replayed):** 47 distinct statements. All but one run in 0.1–6.4 ms in PostgreSQL, from shared buffers (0 blocks read from disk):
- live rows of one log, `project_id = $1 AND log_type = $2 AND live ORDER BY submittal_ref, rev, id`: 4.1–5.5 ms, 800 rows / 795 KiB, bitmap index scan + quicksort;
- corrections of a project (corrections_project_id_created_at_idx): 0.8–6.4 ms;
- revision keys of a project (2,400 rows): 2.2–4.4 ms;
- active files (source_files_project_id_log_type_source_status_idx): 5.3 ms;
- the KPI counts from v_kpi_latest (mv_kpi_latest_key): 6.7 ms;
- the session lookup (app_session_by_token_hash): 21.6 ms worst, usually much less.

The small reference tables (reference_sets, disciplines, categories, status codes, …) are sequential scans of a few pages each: correct for their size, no index needed.

**Findings and recommendations (numbers from this run):**

- **I1 (fixed, R-DB4 closed): "which logs have rows".** Before: `SELECT project_id, log_type FROM submittal_rows WHERE project_id IN (<40 ids>) AND live GROUP BY 1, 2` read all 96,000 rows, 294–381 ms (a parallel seq scan; on Windows most of it is worker start-up). Now answered from the ACTIVE source files (one small grouped read). The project list dropped from 354 to 114 ms and from 46 to 6 statements. Invariant relied on: every live row belongs to an ACTIVE source file. It is asserted after real syncs in integrity-rules; a production check is `SELECT count(*) FROM submittal_rows r JOIN source_files f ON f.id = r.source_file_id WHERE r.removed_at IS NULL AND r.retired_at IS NULL AND f.status <> 'ACTIVE'` = 0.

- **P1 (improved, R-PERF1 still open): the portfolio endpoints.** Statements per call 923 -> 20 (about 23 per project -> fixed); database time per call (summed client time) 7.6 s -> 0.84 s; ADMIN endpoint time -30 to -40 %. What remains, measured:
  (1) Each call still moves every live row of every visible project into the API: 32,690 rows, about 31 MB, for 40 projects, then evaluates them in packages/domain. That is the remaining ~1.2–2 s. For scale: the database aggregates the same rows in 25 ms (v_kpi_latest), so the cost is the transfer and the per-call evaluation, not the data.
  (2) The one batched row read takes 100–185 ms (272 ms worst): a parallel sequential scan with a sort that spills to disk ("external merge", default work_mem 4 MB) because 32,000 wide rows are ordered by Ref. and Rev. Without parallel workers 114 ms; with the proposed partial index 100 ms (no real gain: it reads every row anyway).
  (3) The ENGINEER calls (10 projects, 8,000 rows) did not get faster: 183 ms with parallel workers vs 22 ms without. Parallel worker start-up costs ~150 ms per query on Windows but little on Linux. Check on Azure before tuning (max_parallel_workers_per_gather).
  Next steps, in order of effect (backend, with the performance test; owner decision D68 / ADR-0020 for the next round):
  (a) the ADR-0020 cache (D68) and summary tables filled from packages/domain outputs (option A in the follow-ups), so a portfolio call reads precomputed domain results instead of re-evaluating every row;
  (b) where rows are still read, select only the columns the rules need and drop the ORDER BY for aggregations (smaller transfer, no sort spill);
  (c) paging the portfolio register in SQL needs its own design note first: filters on derived values must give the same result as packages/domain.

- **Re-import commit (R-PERF5).** Analyse + commit of the same 867-row MS file again, as the performance test measured. Before: 3.8 s on a quiet machine (8.4 s on a busy one), 949 statements. After the backend's fix: **1.7 s, 81 statements** (measured while a browser test run shared the laptop).

| What | Before: statements / client ms | After: statements / client ms | Fix |
|---|---|---|---|
| "Touch" of each unchanged row (source file, run, sheet, row number, warnings, updated_at) | 867 / 1,316–2,979 | **1 / 79** | set-based UPDATE … FROM jsonb_to_recordset (touchSubmittalRows, `apps/api/src/database/queries/sync-rows.queries.ts`; test dbtests/sync-rows 3/3) |
| refresh_kpi_views() (REFRESH CONCURRENTLY of both views over ALL projects) | 1 / 1,240–2,486 | 1 / 1,054 (now 62 % of the commit) | option (A), next round (ADR-0020 section "KPI summary tables") |
| `SELECT … WHERE id IN (NULL)` (empty id list still sent) | 2 / 157 each | **0** | the correction reads skip empty lists (backend) |
| Everything else | 79 / < 300 | 79 / < 100 | none |

Side observation from the same run (single run on a shared machine, so the 1.3–1.5 s range above stays the reported figure): the ADMIN portfolio calls came in at 1.0–1.1 s and the project list at 61 ms; for the first time no statement exceeded the 250 ms budget.

- **P2: 15 of 21 secondary indexes on submittal_rows are never used by the app.** Scans by the measured traffic: `project_id, removed_at` 345, `(project_id, log_type, location_3)` 149 (the planner uses it as a small `(project_id, log_type)` prefix index), `revision_state, status` 1; all others 0. The register filters, sort and search run in memory, so the per-column filter indexes, the date indexes, the live_latest / live_overdue partial indexes, the trigram index (17 MB) and `(project_id, log_type, submittal_ref, rev)` (9.6 MB; the revision history matches the Ref. case-insensitively, which a b-tree cannot serve) are dead weight. The indexes are larger than the table (67 MB vs 43 MB).
  Write cost, measured: one project re-synced (all 2,400 rows of its 3 logs rewritten, rolled back): **227 ms and 8.3 MB WAL with all 22 indexes, 64 ms and 2.5 MB WAL without the 17 unused** (about 3.5x faster, 3.4x less WAL).
  Recommendation (contract step, architect approval, one migration):
  - Keep the primary key, `UNIQUE (project_id, row_key)` (sync upsert), `source_file_id` (foreign key), `present_in_file` (sync diff; not exercised by this read traffic), `project_id, removed_at`, and one `(project_id, log_type, …)` prefix index.
  - Drop the other 15 (~43 MB) only after `pg_stat_user_indexes` on Azure confirms 0 scans over 2–4 weeks of real use.
  - Keep `search_text` / `submittal_ref_rev` / `log_type_subcontractor` instead if the API moves search, revision history or the subcontractor page into SQL.

- **P3: no N+1 inside a project page; no missing index on a hot path.** No sequential scan of submittal_rows anywhere except I1.

Status of the performance test: 4/5 assertions pass. The statement budget (250 ms) fails on I1 on purpose, until I1 is fixed.

## 2. Backup and disaster-recovery testing

### 2.1 Recovery level (owner decision D64)
Azure Database for PostgreSQL Flexible Server, Burstable B2s: automated backups with point-in-time restore (PITR) for 30 days; geo-redundant backup copy in UAE Central (only settable at server creation; `infra/azure/main.bicep` `postgresBackupRetentionDays = 30`, `postgresGeoRedundantBackup = true`); no high-availability standby, so "failover" means restoring to a NEW server. Targets: RPO about minutes in-region (continuous WAL archiving), up to ~1 h for a geo-restore; RTO about 1 h in-region, a few hours for a geo-restore. The on-prem / manual path is the nightly logical dump of `scripts/db/backup.mjs` (RPO up to 24 h for app-only data; Excel rows come back with the next sync).

### 2.2 Local drill (`scripts/ops/backup-drill/drill.mjs`): what it does
`node scripts/ops/backup-drill/drill.mjs [--projects 40] [--rows 800] [--port 55441] [--pg-bin <dir>] [--keep]`
1. A throw-away PostgreSQL 16 cluster (fsync on, so the timings are honest) on a free port. Never 54329 / 3000 / 3100 / 4000. Every child process gets an explicit DATABASE_URL, because the CLIs fall back to the dev database when it is missing.
2. A source database built as production is (lib/prepare.mjs): docs/ops/db-roles.sql (the go-live script, via psql), `prisma migrate deploy` and `pg-boss migrate` as innovo_migrator, the reference seed and the first admin through the operations CLI (= `node dist/db.js seed | admin:create` of the image), the volume data set (96,000 rows, 49 tables, 233,265 rows in all), and an ENGINEER with a known argon2id password, member of 10 projects.
3. Backup with **scripts/db/backup.mjs** (the nightly script: pg_dump -Fc as the migrator with app.user_role=SYSTEM, verified with pg_restore --list).
4. Restore with **scripts/db/restore.mjs** following docs/data/database.md section 8:
   - a NEW database;
   - docs/ops/db-roles.sql;
   - restore.mjs (refuses a non-empty target; restores without --clean; skips the schemas and extensions db-roles.sql already made; re-applies the public grants; refreshes the KPI views; ANALYZE);
   - db-roles.sql again;
   - migrate deploy (must be a no-op) and migrate status.

   Variant B (target only owned by the migrator, roles afterwards) remains as a fallback in the script; it is no longer needed.
5. Verify (lib/fingerprint.mjs), source vs restore: row counts of all 49 tables (public, pgboss, app_private); md5 of the full content of 17 key tables (projects, users, members, files, runs, submittal_rows, corrections, comments, issues, snapshots and their rows, audit_log, reference lists, _prisma_migrations); policies (71), RLS enabled / FORCEd (32 tables), table grants, job-schema grants, function ACLs, function bodies / SECURITY DEFINER / search_path, owners, triggers, indexes, constraints, views and their options, materialized views populated + content, default privileges, extensions, database owner and ACL, the principals copy.
6. App checks on the restored database (lib/checks.mjs), with the production logins:
   - api login: not superuser, no BYPASSRLS;
   - admin and engineer sign in as the API does (AUTH lookup by e-mail + argon2id verify of the stored hash);
   - admin sees 40/40 projects; engineer sees only the 10 member projects (projects, rows, KPI view; 0 foreign rows) and can write a comment;
   - the api login claiming SYSTEM sees 0 rows; audit_log UPDATE refused (42501);
   - the worker login reads the pg-boss queue (13 tables) and sees all 96,000 rows as SYSTEM;
   - restore.mjs refuses a database that already has tables (11 checks in all).

Result: var/backup-drill/<timestamp>/result.json (git-ignored).

### 2.3 Results (laptop, 26 Nov 2026, run 2026-11-26T06-20-46, after the R1–R3 fixes)
- **Data and definitions: 0 differences** between source and restore. A CHECK's deparsed text can nest AND groups differently after a restore (project_images_focal_point); the comparison ignores parentheses, and it is the same constraint.
- **App checks: 11/11 PASS** (incl. restore.mjs refusing a non-empty target: exit 1, "already has 39 tables").
- Even before the second db-roles.sql run the restore is already complete (0 differences): the job-queue tables inherit the default privileges db-roles.sql set before the restore. The second run stays in the runbook as the safety net.
- **Timings (local RTO):**

| Step | s |
|---|---|
| Backup: pg_dump -Fc (10.3 MiB) + pg_restore --list check | 1.6–2.3 |
| Create the NEW database + db-roles.sql | 1.4 |
| restore.mjs (emptiness check, list filter, pg_restore, public grants, KPI refresh, ANALYZE, counts) | 23.9 |
| db-roles.sql again | 0.3 |
| prisma migrate deploy (no-op) + migrate status | 6.2 |
| Verification (fingerprint) + app checks | 3.5 |
| **RTO measured, CREATE DATABASE to the last check passing** | **37.3** (previous run 34.8) |

For comparison: building the same source from zero takes ~35 s (migrations 4.7 s, seed 2.5 s, data 27 s).

### Defects found in the logical restore path, all FIXED 26 Nov (scripts/db/restore.mjs + docs/data/database.md section 8). Azure PITR / geo-restore were never affected (they are physical).
- **R1 (fixed): the runbook failed as written.** `pg_restore --clean` into a database prepared by db-roles.sql stopped at `DROP EXTENSION pg_trgm` ("must be owner of extension"). Now restore.mjs restores into a NEW empty database only, without --clean, and skips the archive's entries for schemas and extensions the target already has (pg_restore -l, then -L: pg_trgm, pgboss and their comments).
- **R2 (fixed): on Windows restore.mjs silently skipped its post-restore step.** psql stops reading options at the first plain argument, so `psql <url> -X -c …` ignored the grants and the counts (0 of 176 runtime table grants). Now `psql -X -v ON_ERROR_STOP=1 … -c … -d <url>`; any psql failure stops the script. The same order is now used in the anonymise command (docs/data/database.md, scripts/db/anonymise.sql).
- **R3 (fixed): job-queue grants and default privileges are not in a `--no-privileges` dump.** The runbook now runs db-roles.sql before AND after restore.mjs, and restore.mjs ends with a "NEXT (required): run docs/ops/db-roles.sql again" notice.
- docs/data/database.md section 8 rewritten: the 7-step runbook (NEW database, then db-roles.sql, then restore.mjs, then db-roles.sql again, then migrate deploy, then re-point + sync), why this order, and the tested results.

### 2.4 Azure procedures (run on Azure; the infrastructure steps are in docs/ops/runbook.md)
PITR and geo-restore are physical restores: roles, passwords, grants, default privileges, extension ownership and RLS come back exactly as they were. Variables: `RG`, `P` (name prefix), `OLD` (current server).

**(a) Check the backup configuration** (at go-live and quarterly):
```
az postgres flexible-server show -g $RG -n $OLD --query "{geo:backup.geoRedundantBackup, days:backup.backupRetentionDays, earliest:backup.earliestRestoreDate, ha:highAvailability.mode}" -o table
```
Expected: geo Enabled, days 30, ha Disabled. `earliest` is the oldest restorable point (about 30 days back).

**(b) Point-in-time restore to a NEW server** (data mistake, bad migration, lost server; RPO = the restore time chosen):
```
NEW=$P-pg-restored-$(date +%m%d%H%M)
time az postgres flexible-server restore -g $RG -n $NEW --source-server $OLD --restore-time "<UTC, e.g. 2026-12-01T08:00:00Z>" \
  --subnet $(az network vnet subnet show -g $RG --vnet-name $P-vnet -n postgres --query id -o tsv) \
  --private-dns-zone $P-pg.private.postgres.database.azure.com
```
Verify BEFORE pointing the apps at it, from a machine that reaches the private servers (a VM or Cloud Shell in the VNet), with the migrator login of each server. verify.mjs runs from a temporary VM in a non-delegated `ops` subnet of $P-vnet, deleted before the infrastructure re-run (docs/ops/runbook.md):
```
read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL      # postgresql://innovo_migrator:...@<OLD>.postgres.database.azure.com/innovo_submittals?sslmode=require
read -rs RESTORED_DATABASE_URL && export RESTORED_DATABASE_URL  # the same on <NEW>
node scripts/ops/backup-drill/verify.mjs --json verify.json
```
Every catalog part must be identical (policies, RLS, grants, functions, triggers, indexes, constraints, views, default privileges, extensions, migrations). Row counts may be lower than on the live server (it is older), never a missing table. Then the runbook:
- set `postgresServerName = '<NEW>'`, re-run the infrastructure deployment with the current image tag, and restart api / worker / web;
- check `/api/ready`, sign in, and sync each log (Excel is the master, so rows changed after the restore point come back);
- delete the old server only after the users confirm.

App-only data after the restore point (comments, corrections, issues, snapshots) is lost: that is the RPO.

**(c) Geo-restore to UAE Central** (region outage), inside the DR stack of the runbook:
```
az postgres flexible-server geo-restore -g $DR_RG -n $P-pg-geo -l uaecentral --source-server <resource id of OLD> \
  --subnet <DR postgres subnet id> --private-dns-zone $P-pg.private.postgres.database.azure.com
```
Then /api/ready, sign-in and the counts. RPO = Azure's geo-copy lag (up to ~1 h). Moving back to UAE North later is the logical path of docs/data/database.md section 8, tested locally (2.3).

**(d) Measure RTO / RPO on Azure** (rehearsal once before go-live, then yearly, in a throw-away resource group): record the `time` of the restore command, of the infrastructure re-run and of the app restart until /api/ready answers. RPO = restore time minus the newest `audit_log.created_at` / `sync_runs.started_at` in the restored server.

### 2.5 Tested locally vs run on Azure
| Item | Laptop | Azure |
|---|---|---|
| Nightly logical backup (backup.mjs) + restore into a new database (runbook, restore.mjs) | Done: 0 differences, 11/11 app checks, RTO 37 s / 154 MB; R1–R3 found and fixed | Used for on-prem and for the move back from UAE Central |
| RLS, policies, grants, logins after a restore | Done (logical restore) | verify.mjs after PITR / geo-restore |
| Backup configuration (30 days, geo ON, no HA) | Bicep reviewed (main.bicep) | (a): run on Azure |
| PITR to a new server, RTO in-region (target 1 h) | Not possible locally | (b) + (d): run on Azure |
| Geo-restore to UAE Central (target a few hours) | Not possible locally | (c) + (d): run on Azure |
| Failover | None (no HA by D64) | = (b) or (c) |

## 3. Risks (IDs of docs/testing/design/risk-register.md)
- **R-DB1 (mitigated):** C1 / C2, a correction racing a sync (lost conflict, deadlock). Fixed 26 Nov (advisory log lock, ADR-0012 A1); regression tests in place.
- **R-DB2 (mitigated):** defects R1–R3 of the logical restore path, fixed 26 Nov; the path is only exercised by the drill, so re-run scripts/ops/backup-drill/drill.mjs quarterly.
- **R-DB3 (low):** index write amplification. 22 indexes on submittal_rows make each sync about 3.5x slower and write about 3.4x more WAL than needed (P2). Drop the 15 unused after production usage statistics confirm it.
- **R-DB4 (mitigated, closed):** I1, "which logs" now from ACTIVE source files; project list 354 -> 114 ms.
- **R-DB5 (low, run on Azure):** Azure RTO / RPO not measured yet; rehearsal 2.4 (d) before go-live.
- **R-PERF1 (open, planned, D68), re-measured:** 923 -> 20 statements, ADMIN portfolio KPIs 2.4 -> 1.5 s; the rest is per-row work in the API (ADR-0020, next round).
- **R-PERF5 (mitigated in part):** a re-import commit of 867 rows went from 3.8 s / 949 statements to 1.7 s / 81 statements. Done: the set-based touch UPDATE (867 -> 1 statement, 1.3–3.0 s -> 79 ms) and the empty-list skip (2 x 157 ms removed). Open: refresh_kpi_views() at ~1.05 s, which grows with total data. Fix: option (A) per-log KPI summary tables, next round (ADR-0020).


**Follow-ups:**
- (A) KPI summary tables, approved for the next round (architecture review, with the D68 cache migration, ADR-0020): replace the materialized views refreshed over ALL projects (1.2–2.5 s per commit today, growing with total data) with per-project + log tables written inside the sync transaction. Their content comes from packages/domain outputs, not from SQL rules; the exact contract is settled in the ADR-0020 review. Expand/contract migration; drop the materialized views in a later release.
- Done 26 Nov: batched "touch" UPDATE in the sync and no query for an empty id list (R-PERF5, commit 3.8 -> 1.7 s).
- Portfolio via the ADR-0020 cache and fewer columns (P1 a–b); register paging in SQL after a design note (P1 c).
- Drop the unused indexes after 2–4 weeks of production statistics (R-DB3, migration with architecture review).
- Check parallel-query cost on Azure (max_parallel_workers_per_gather) before any tuning.

## 4. Files
- Tests (`apps/api/test/dbtests/`): integrity-catalog, integrity-rules, integrity-triggers, tx-import, tx-month-close, tx-correction-sync, perf-explain (.int.test.ts); helpers world.ts, integrity-probes.ts, import-support.ts, gate.ts, locks.ts, volume.sql, volume.ts, sql-capture.ts, explain.ts, perf-probes.ts. Also `apps/api/test/db/encoding.int.test.ts`.
- Drill: `scripts/ops/backup-drill/drill.mjs`, `verify.mjs`, `lib/{cluster,prepare,fingerprint,checks}.mjs`.
- Restore: `scripts/db/restore.mjs` (fixed R1–R3); runbook in `docs/data/database.md` section 8.
- Shared lock helper: `apps/api/src/database/queries/log-lock.queries.ts` (+ .test.ts).
- Results (git-ignored): var/dbt/perf-explain.md / .json, var/backup-drill/2026-11-26T06-20-46/result.json.
- Re-run: the vitest command of 1.1, one file at a time; `DBT_PERF=1 [DBT_PROJECTS=40] [DBT_ROWS_PER_LOG=800]` for perf-explain (about 100 s); `node scripts/ops/backup-drill/drill.mjs` (about 90 s, needs the PostgreSQL 16 client tools: --pg-bin or PG_BIN).
