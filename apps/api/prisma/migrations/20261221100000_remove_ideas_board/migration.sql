-- Product owner decision of 16 Dec 2026: the Ideas board (ADR-0021) is removed. Its three tables held nothing that any
-- other part of the app uses. The entries "idea.*" in audit_log stay: the log is append-only.

-- Grants of the runtime role (replaces the function of the last migration that set it: the ideas tables left out).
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
  GRANT SELECT ON "v_submittal_effective", "v_project_status_codes", "v_kpi_latest", "v_kpi_monthly" TO innovo_app;
  REVOKE ALL ON "mv_kpi_latest", "mv_kpi_monthly" FROM innovo_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO innovo_app;
  REVOKE ALL ON FUNCTION "refresh_kpi_views"(), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION "refresh_kpi_views"(), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) TO innovo_app;
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM innovo_app;
  END IF;
END
$fn$;

DROP TABLE "idea_votes";
DROP TABLE "idea_comments";
DROP TABLE "ideas";
DROP TYPE "IdeaStatus";

SELECT "app_grant_runtime_privileges"();
