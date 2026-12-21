-- ADR-0029 (and ADR-0030: the KPI digest of a log, section 2): the register index. What the register filters and sorts each row by, written by the application from the
-- outputs of packages/domain (registerIndexOf), so the register is filtered, sorted, counted and paged in SQL and the API
-- holds one page instead of every row of the portfolio. SQL only compares these values; it never derives them.
--
-- Expand only. No backfill: the values come from packages/domain, and computing them here would be a second
-- implementation of the rules (ADR-0029 section 9). Empty tables mean every log is stale: the worker's start-up scan
-- fills them and the read guard covers a request that arrives first. Old code ignores both tables.
--
-- Text order (ADR-0029 R1, decided 18 Dec 2026): no ICU collation. PostgreSQL's ICU (67 in the embedded test server, the
-- OS's in the image, Azure's own) and Node's bundled ICU (78) order curly quotes and some Arabic and currency signs
-- differently, and any upgrade would move the order again. The *_sort columns hold a sort key built in packages/domain;
-- the queries order them with COLLATE "C" (byte order of UTF-8 = code point order), exactly as the domain compares them.
-- The column collation stays the database default: COLLATE "C" is written in every ORDER BY (the default differs:
-- C in the embedded server, en_US.utf8 in the image), and equality on keys is byte equality under either.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. register_rows: one row per submittal_rows row (live, retired and removed).
-- ---------------------------------------------------------------------------------------------------------------------
-- CreateTable
CREATE TABLE "register_rows" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    -- TEXT, not the "LogType" enum: under row-level security PostgreSQL may use a condition as an index condition only when
    -- its operator is LEAKPROOF (text = is, enum = is not), so with the enum every query read every log type's rows of
    -- an index and filtered them (measured in WP-D3). The CHECK keeps the enum's values; the writes go through it too.
    "log_type" TEXT NOT NULL,
    "removed" BOOLEAN NOT NULL,
    "retired" BOOLEAN NOT NULL,
    "revision_state" "RevisionState" NOT NULL,
    "status" TEXT,
    "status_sort" TEXT,
    "submittal_ref_sort" TEXT,
    "ref_key" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "discipline_sort" TEXT,
    "category_sort" TEXT,
    "group_sort" TEXT,
    "subcontractor_sort" TEXT,
    "discipline_key" TEXT NOT NULL,
    "category_key" TEXT NOT NULL,
    "group_key" TEXT NOT NULL,
    "subcontractor_keys" TEXT[] NOT NULL,
    "location1_key" TEXT,
    "location2_key" TEXT,
    "location3_key" TEXT,
    "range_date" DATE,
    "planned_submission_date" DATE,
    "date_submitted" DATE,
    "date_returned" DATE,
    "due_date" DATE,
    "days_under_review" INTEGER,
    "submission_delay_days" INTEGER,
    "overdue_days" INTEGER NOT NULL,
    "overdue_age_days" INTEGER,
    "late_vs_plan" BOOLEAN NOT NULL,
    "rejected_twice" BOOLEAN NOT NULL,
    "look_ahead" TEXT[] NOT NULL,
    "search_values" TEXT[] NOT NULL,
    "content_hash" TEXT NOT NULL,

    -- The three lists are NOT NULL here only (Prisma cannot say it of a list); an empty list is '{}'.
    CONSTRAINT "register_rows_pkey" PRIMARY KEY ("id"),
    -- The values of the "LogType" enum: a new log type changes both.
    CONSTRAINT "register_rows_log_type_check" CHECK ("log_type" IN ('SD', 'MS', 'AB'))
);

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. register_logs: one row per project + log type, the stamp the index was built for, the filter option values and
--    (ADR-0030, folded in here because this migration was not applied anywhere yet) the KPI digest of the log.
--    log_version 0 = the log had no log_versions row (the sequence starts at 1, so 0 is never a real version).
--    kpi_digest: an opaque value of packages/domain (`digestOf`), SQL NULL until built; digest_revision: the
--    KPI_DIGEST_REVISION it was built with (0 = never built). The digest is fresh when the stamp is and both match.
-- ---------------------------------------------------------------------------------------------------------------------
-- CreateTable
CREATE TABLE "register_logs" (
    "project_id" UUID NOT NULL,
    "log_type" "LogType" NOT NULL,
    "log_version" BIGINT NOT NULL,
    "settings_hash" TEXT NOT NULL,
    "business_day" DATE NOT NULL,
    "rules_revision" INTEGER NOT NULL,
    "filter_values" JSONB NOT NULL,
    "row_count" INTEGER NOT NULL,
    "kpi_digest" JSONB,
    "digest_revision" INTEGER NOT NULL DEFAULT 0,
    "rebuilt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "register_logs_pkey" PRIMARY KEY ("project_id","log_type")
);

-- The rows of a log (the build reads its hashes; the scope of every query) and of a whole Ref. (presenting a page).
-- Every index is a write per row on a sync and on each day change: only what was measured (ADR-0029 WP-D3).
-- CreateIndex
CREATE INDEX "register_rows_project_id_log_type_ref_key_idx" ON "register_rows"("project_id", "log_type", "ref_key");

-- Measured (WP-D3, 18 Dec 2026, 100 projects x 3 logs x 5,000 rows): the portfolio page 1 read the whole table (627 MB)
-- to count and sort. The latest live rows in the default order (log type, Ref. key COLLATE "C", Rev., id; NULLS LAST is
-- the ascending default), with the project beside them for the scope and row-level security: page 1 in the default
-- order stops after one page, and the total of the latest live rows is counted from this index alone (an index-only
-- scan). Not in schema.prisma (Prisma cannot write a partial index), like submittal_rows_present_in_file_idx. None of its
-- columns changes on the daily refresh of day-dependent values.
CREATE INDEX "register_rows_live_latest_order_idx" ON "register_rows"
  ("log_type", "submittal_ref_sort" COLLATE "C", "rev", "id") INCLUDE ("project_id")
  WHERE "revision_state" = 'L' AND NOT "removed" AND NOT "retired";

-- An index-only scan reads the heap for every page not marked all-visible: vacuum after 5 % of the rows were added or
-- changed (the default is 20 %), so the visibility map catches up soon after a sync or the daily refresh.
-- fillfactor 90: the daily refresh changes no indexed column, so with free space on the page its updates stay heap-only
-- (HOT: no new index entries); it applies to pages written from now on, and the table is empty here. 90, not 80: the
-- reads that scan the rows (filters, other sorts, q) grow with the heap; measured in WP-D3 on 18-21 Dec 2026.
ALTER TABLE "register_rows" SET (
  fillfactor = 90,
  autovacuum_vacuum_scale_factor = 0.05,
  autovacuum_vacuum_insert_scale_factor = 0.05,
  autovacuum_analyze_scale_factor = 0.05
);

-- AddForeignKey
ALTER TABLE "register_rows" ADD CONSTRAINT "register_rows_id_fkey" FOREIGN KEY ("id") REFERENCES "submittal_rows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "register_rows" ADD CONSTRAINT "register_rows_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "register_logs" ADD CONSTRAINT "register_logs_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Row-level security (ADR-0019), the policy of log_versions: members of the project, admins and SYSTEM. The values
--    do not depend on who writes them (the policies of submittal_rows and corrections filter by membership only), so a
--    sync (SYSTEM), a correction (Technical Manager) and the read guard (the reader) may all write the logs they see.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE "register_rows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "register_rows" FORCE ROW LEVEL SECURITY;
CREATE POLICY "register_rows_member" ON "register_rows" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));
ALTER TABLE "register_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "register_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "register_logs_member" ON "register_logs" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Grants of the runtime role: the function of migration 20261223100000 plus the two tables, which the application
--    writes (ADR-0029 section 8). docs/ops/db-roles.sql needs no change (no new role).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "app_grant_runtime_privileges"() RETURNS void
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_app') THEN
    RAISE NOTICE 'role innovo_app does not exist yet: grants skipped (docs/ops/db-roles.sql)';
    RETURN;
  END IF;
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  GRANT USAGE ON SCHEMA public TO innovo_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON
    "users", "sessions", "template_versions", "reference_sets", "disciplines", "discipline_variants", "category_groups",
    "categories", "material_items", "status_codes", "mapping_profiles", "projects", "project_images", "project_members",
    "location_values", "source_files", "sync_runs", "sync_holds", "row_warnings", "review_rows", "skipped_rows",
    "submittal_rows", "comments", "attachments", "issues", "integration_state", "lessons",
    "month_reports", "register_rows", "register_logs"
    TO innovo_app;
  -- A merge of subcontractor names is added and undone, never changed.
  GRANT SELECT, INSERT, DELETE ON "subcontractor_aliases" TO innovo_app;
  -- A link of an issue to a submittal is added and taken away, never changed.
  GRANT SELECT, INSERT, DELETE ON "issue_submittals" TO innovo_app;
  GRANT SELECT, INSERT, DELETE ON "login_attempts" TO innovo_app;
  -- Append-only: corrections are updated (status changes) but never deleted; snapshots are only inserted and read.
  -- Purges go through the app_purge_* functions (c).
  REVOKE DELETE, TRUNCATE ON "corrections", "month_snapshots", "month_snapshot_rows", "month_report_versions",
    "submittal_changes" FROM innovo_app;
  GRANT SELECT, INSERT, UPDATE ON "corrections" TO innovo_app;
  GRANT SELECT, INSERT ON "month_snapshots", "month_snapshot_rows", "month_report_versions", "submittal_changes" TO innovo_app;
  REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM innovo_app;
  GRANT SELECT, INSERT ON "audit_log" TO innovo_app;
  GRANT SELECT ON "v_submittal_effective", "v_project_status_codes", "v_kpi_latest" TO innovo_app;
  -- Written only by the functions and triggers of the owner.
  REVOKE ALL ON "kpi_latest_counts", "log_versions" FROM innovo_app;
  GRANT SELECT ON "kpi_latest_counts", "log_versions" TO innovo_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO innovo_app;
  REVOKE ALL ON FUNCTION "refresh_kpi_views"(), "refresh_log_kpis"(uuid, "LogType"), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION "refresh_kpi_views"(), "refresh_log_kpis"(uuid, "LogType"), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) TO innovo_app;
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM innovo_app;
  END IF;
END
$fn$;

SELECT "app_grant_runtime_privileges"();
