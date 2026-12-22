-- ADR-0032 (amendment of 22 Dec 2026): the notes about kept copies of uploaded log files get a table of their own, owned by
-- the importing module. Until now they shared `integration_state`, the key-value table of the SharePoint integration
-- (delta link, encrypted delegated token), under the keys 'legacy-upload.*':
--   legacy-upload.<upload id>        an analysed upload waiting for its import (24 hours)
--   legacy-upload.copy.<storage key> the note made of every copy before its bytes are stored
--   legacy-upload.pruned.<file id>   the copy of a deleted source file, handed to the nightly sweep
-- Expand only: the table is created and the existing notes are COPIED. The rows in `integration_state` stay, so the
-- previous release still finds them after a rollback (it reads and writes only there). They are deleted, and the policy
-- of `integration_state` goes back to admin / system only, in a later migration, once no running release reads them:
--   DELETE FROM "integration_state" WHERE "key" LIKE 'legacy-upload.%';

-- CreateTable
CREATE TABLE "upload_notes" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_notes_pkey" PRIMARY KEY ("key")
);

-- The notes as they are now, with their age (the sweep goes by it). FORCE ROW LEVEL SECURITY also binds the migration's
-- role, so the copy reads as SYSTEM.
SELECT set_config('app.user_role', 'SYSTEM', false);
INSERT INTO "upload_notes" ("key", "value", "updated_at")
SELECT "key", "value", "updated_at" FROM "integration_state" WHERE "key" LIKE 'legacy-upload.%'
ON CONFLICT ("key") DO NOTHING;
SELECT set_config('app.user_role', '', false);

-- Row-level security (ADR-0019), the rule these keys had in `integration_state`: a note belongs to its uploader (the
-- JSON value names them in "uploadedBy"); admins and the system (the nightly sweep, the file prune) see every note.
-- Every value is JSON: the application writes nothing else here.
ALTER TABLE "upload_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "upload_notes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "upload_notes_uploader" ON "upload_notes" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR ("value"::jsonb ->> 'uploadedBy') = (SELECT "app_user_id"())::text)
  WITH CHECK ((SELECT "app_is_privileged"()) OR ("value"::jsonb ->> 'uploadedBy') = (SELECT "app_user_id"())::text);

-- Grants of the runtime role: the function of migration 20261225100000 plus the new table. docs/ops/db-roles.sql needs
-- no change (no new role).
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
    "month_reports", "register_rows", "register_logs", "upload_notes"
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
