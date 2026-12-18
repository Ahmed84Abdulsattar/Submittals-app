-- ADR-0020: a version per log (what the cache of evaluated rows is checked against) and the KPI counts kept per log, so a
-- sync or a correction recounts its own log and not the whole portfolio. Also: the status chart data of migration
-- 20261220100000 again, this time with the context row-level security asks for, and the indexes no query reads.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. log_versions: one row per project + log type. The number comes from a sequence, so it is never used twice, not even
--    after a rollback: the same number always means the same rows and corrections.
-- ---------------------------------------------------------------------------------------------------------------------
-- CreateTable
CREATE TABLE "log_versions" (
    "project_id" UUID NOT NULL,
    "log_type" "LogType" NOT NULL,
    "version" BIGSERIAL NOT NULL,

    CONSTRAINT "log_versions_pkey" PRIMARY KEY ("project_id","log_type")
);

-- CreateTable
CREATE TABLE "kpi_latest_counts" (
    "project_id" UUID NOT NULL,
    "log_type" "LogType" NOT NULL,
    "discipline" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "subcontractor" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "rows" INTEGER NOT NULL,
    "overdue_rows" INTEGER NOT NULL,
    "awaiting_return_rows" INTEGER NOT NULL,

    CONSTRAINT "kpi_latest_counts_pkey" PRIMARY KEY ("project_id","log_type","discipline","group_name","subcontractor","status")
);

-- AddForeignKey
ALTER TABLE "log_versions" ADD CONSTRAINT "log_versions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "kpi_latest_counts" ADD CONSTRAINT "kpi_latest_counts_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security (ADR-0019). A cached log is served only to a caller who can read its version here, so the policy is
-- the one of the rows themselves.
ALTER TABLE "log_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "log_versions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "log_versions_member" ON "log_versions" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));
ALTER TABLE "kpi_latest_counts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kpi_latest_counts" FORCE ROW LEVEL SECURITY;
CREATE POLICY "kpi_latest_counts_member" ON "kpi_latest_counts" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));

-- The bump: once per statement and log that really changed. Owner rights + SYSTEM context, as refresh_kpi_views().
CREATE FUNCTION "app_bump_log_versions"() RETURNS trigger LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  caller_role text := coalesce(current_setting('app.user_role', true), '');
BEGIN
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  IF TG_TABLE_NAME = 'corrections' THEN
    INSERT INTO "log_versions" ("project_id", "log_type")
    SELECT DISTINCT r."project_id", r."log_type" FROM "changed" c JOIN "submittal_rows" r ON r."id" = c."submittal_id"
    ORDER BY 1, 2
    ON CONFLICT ("project_id", "log_type") DO UPDATE SET "version" = nextval('log_versions_version_seq');
  ELSE
    INSERT INTO "log_versions" ("project_id", "log_type")
    SELECT DISTINCT c."project_id", c."log_type" FROM "changed" c
    ORDER BY 1, 2
    ON CONFLICT ("project_id", "log_type") DO UPDATE SET "version" = nextval('log_versions_version_seq');
  END IF;
  PERFORM set_config('app.user_role', caller_role, true);
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION "app_bump_log_versions"() FROM PUBLIC;

CREATE TRIGGER "submittal_rows_bump_insert" AFTER INSERT ON "submittal_rows"
  REFERENCING NEW TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();
CREATE TRIGGER "submittal_rows_bump_update" AFTER UPDATE ON "submittal_rows"
  REFERENCING NEW TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();
CREATE TRIGGER "submittal_rows_bump_delete" AFTER DELETE ON "submittal_rows"
  REFERENCING OLD TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();
CREATE TRIGGER "corrections_bump_insert" AFTER INSERT ON "corrections"
  REFERENCING NEW TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();
CREATE TRIGGER "corrections_bump_update" AFTER UPDATE ON "corrections"
  REFERENCING NEW TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();
CREATE TRIGGER "corrections_bump_delete" AFTER DELETE ON "corrections"
  REFERENCING OLD TABLE AS "changed" FOR EACH STATEMENT EXECUTE FUNCTION "app_bump_log_versions"();

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. KPI counts per log. Same aggregation and same columns as the materialized view it replaces; the bucket of a status
--    is looked up when read, so a changed Lists sheet needs no recount. The monthly view had no reader.
-- ---------------------------------------------------------------------------------------------------------------------
DROP VIEW "v_kpi_latest";
DROP VIEW "v_kpi_monthly";
DROP MATERIALIZED VIEW "mv_kpi_latest";
DROP MATERIALIZED VIEW "mv_kpi_monthly";

-- Read with the rights of the caller: the policies of the table decide, as for the rows.
CREATE VIEW "v_kpi_latest" WITH (security_invoker = true) AS
SELECT k."project_id", k."log_type", k."discipline", k."group_name", k."subcontractor", k."status",
  coalesce(sc."category"::text, '') AS "kpi_category", k."rows", k."overdue_rows", k."awaiting_return_rows"
FROM "kpi_latest_counts" k
LEFT JOIN "v_project_status_codes" sc ON sc."project_id" = k."project_id" AND sc."code" = k."status";

-- The counts of one log, made new. The caller holds the lock of the log (a sync, a correction); the lock here covers a
-- caller that does not, so two recounts of one log never insert the same key.
CREATE FUNCTION "refresh_log_kpis"(p_project_id uuid, p_log_type "LogType") RETURNS void LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  caller_role text := coalesce(current_setting('app.user_role', true), '');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('kpi:' || p_project_id::text || ':' || p_log_type::text, 0));
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  DELETE FROM "kpi_latest_counts" WHERE "project_id" = p_project_id AND "log_type" = p_log_type;
  INSERT INTO "kpi_latest_counts"
  SELECT e."project_id", e."log_type", coalesce(e."discipline", ''), coalesce(e."group_name", ''),
    coalesce(e."subcontractor", ''), coalesce(e."status", ''), count(*)::int,
    count(*) FILTER (WHERE e."overdue_days" > 0)::int,
    count(*) FILTER (WHERE e."date_submitted" IS NOT NULL AND e."date_returned" IS NULL)::int
  FROM "v_submittal_effective" e
  WHERE e."revision_state" = 'L' AND e."project_id" = p_project_id AND e."log_type" = p_log_type
  GROUP BY 1, 2, 3, 4, 5, 6;
  PERFORM set_config('app.user_role', caller_role, true);
END
$fn$;
REVOKE ALL ON FUNCTION "refresh_log_kpis"(uuid, "LogType") FROM PUBLIC;

-- Every log made new: after a restore or an anonymised copy (scripts/db), never in a request.
CREATE OR REPLACE FUNCTION "refresh_kpi_views"() RETURNS void LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  caller_role text := coalesce(current_setting('app.user_role', true), '');
  log record;
BEGIN
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  FOR log IN
    SELECT "project_id", "log_type" FROM "submittal_rows" UNION SELECT "project_id", "log_type" FROM "kpi_latest_counts"
    ORDER BY 1, 2
  LOOP
    PERFORM "refresh_log_kpis"(log."project_id", log."log_type");
  END LOOP;
  PERFORM set_config('app.user_role', caller_role, true);
END
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Data, as SYSTEM: FORCE ROW LEVEL SECURITY also binds the migration's role.
-- ---------------------------------------------------------------------------------------------------------------------
SELECT set_config('app.user_role', 'SYSTEM', false);
INSERT INTO "log_versions" ("project_id", "log_type")
  SELECT DISTINCT "project_id", "log_type" FROM "submittal_rows" ORDER BY 1, 2;
SELECT "refresh_kpi_views"();
-- 20261220100000 ran without the context and changed nothing for a migrator without superuser rights.
UPDATE "status_codes" SET "in_distribution" = true, "updated_at" = now()
  WHERE "code" IN ('D', 'E', 'TR') AND NOT "in_distribution";
SELECT set_config('app.user_role', '', false);

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Indexes no query reads (the register filters and searches the evaluated rows in memory): each cost a write per row
--    on every sync. Kept: the primary key, (project_id, row_key), (project_id, log_type, submittal_ref, rev) and
--    (source_file_id). The column search_text stays, empty for new rows, until the release after this one.
-- ---------------------------------------------------------------------------------------------------------------------
DROP TRIGGER "submittal_rows_search_text" ON "submittal_rows";
DROP FUNCTION "submittal_rows_set_search_text"();
DROP INDEX "submittal_rows_search_text_idx";
DROP INDEX "submittal_rows_live_latest_idx";
DROP INDEX "submittal_rows_live_overdue_idx";
DROP INDEX "submittal_rows_present_in_file_idx";
DROP INDEX "submittal_rows_log_type_subcontractor_project_id_idx";
DROP INDEX "submittal_rows_project_id_log_type_revision_state_status_idx";
DROP INDEX "submittal_rows_project_id_log_type_discipline_idx";
DROP INDEX "submittal_rows_project_id_log_type_group_name_idx";
DROP INDEX "submittal_rows_project_id_log_type_category_idx";
DROP INDEX "submittal_rows_project_id_log_type_subcontractor_idx";
DROP INDEX "submittal_rows_project_id_log_type_location_1_idx";
DROP INDEX "submittal_rows_project_id_log_type_location_2_idx";
DROP INDEX "submittal_rows_project_id_log_type_location_3_idx";
DROP INDEX "submittal_rows_project_id_log_type_date_submitted_idx";
DROP INDEX "submittal_rows_project_id_log_type_date_returned_idx";
DROP INDEX "submittal_rows_project_id_log_type_planned_submission_date_idx";
DROP INDEX "submittal_rows_project_id_retired_at_idx";
DROP INDEX "submittal_rows_project_id_removed_at_idx";

-- Grants of the runtime role (replaces the function of migration 20261221100000).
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
    "month_reports"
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
