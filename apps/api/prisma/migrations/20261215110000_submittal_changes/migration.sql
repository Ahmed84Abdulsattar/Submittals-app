-- ADR-0024: what each sync changed in the input columns of a row, recorded from now on (nothing is made up for the past).

-- CreateTable
CREATE TABLE "submittal_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "submittal_id" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "old_value" JSONB,
    "new_value" JSONB,
    "file_name" TEXT NOT NULL,
    "sync_run_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "submittal_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "submittal_changes_submittal_id_changed_at_idx" ON "submittal_changes"("submittal_id", "changed_at" DESC);
CREATE INDEX "submittal_changes_project_id_idx" ON "submittal_changes"("project_id");

-- AddForeignKey
ALTER TABLE "submittal_changes" ADD CONSTRAINT "submittal_changes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "submittal_changes" ADD CONSTRAINT "submittal_changes_submittal_id_fkey" FOREIGN KEY ("submittal_id") REFERENCES "submittal_rows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Append-only: no update; deleted only with the row it belongs to.
CREATE TRIGGER "submittal_changes_append_only" BEFORE UPDATE OR DELETE ON "submittal_changes"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change_unless_purge"();

-- Row-level security (ADR-0019): the project's members, as the rows themselves.
ALTER TABLE "submittal_changes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "submittal_changes" FORCE ROW LEVEL SECURITY;
CREATE POLICY "submittal_changes_member" ON "submittal_changes" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));

-- D32 / D34: the change records go with the rows. Both functions still return the number of corrections.
CREATE OR REPLACE FUNCTION "app_purge_file_corrections"(p_file_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "submittal_changes" c USING "submittal_rows" r WHERE c."submittal_id" = r."id" AND r."source_file_id" = p_file_id;
  DELETE FROM "corrections" c USING "submittal_rows" r WHERE c."submittal_id" = r."id" AND r."source_file_id" = p_file_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;
CREATE OR REPLACE FUNCTION "app_purge_project_corrections"(p_project_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "submittal_changes" WHERE "project_id" = p_project_id;
  DELETE FROM "corrections" WHERE "project_id" = p_project_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;

-- Grants of the runtime role (replaces the function of migration 20261215100000: submittal_changes added).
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
    "submittal_rows", "comments", "attachments", "issues", "integration_state", "lessons", "ideas", "idea_comments",
    "month_reports"
    TO innovo_app;
  -- Votes are added and taken back, never changed.
  GRANT SELECT, INSERT, DELETE ON "idea_votes" TO innovo_app;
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

SELECT "app_grant_runtime_privileges"();
