-- ADR-0010 A4 (owner decision 14 Dec 2026): the written month-end report. A draft per project and month, frozen with the
-- month's snapshots when an admin confirms it, or automatically (trigger AUTO, no person) when nobody does in time.

-- AlterEnum (the new value is not used in this transaction: the checks below compare text)
ALTER TYPE "SnapshotTrigger" ADD VALUE 'AUTO' BEFORE 'RECLOSE';

-- A month frozen by the system has no closer.
ALTER TABLE "month_snapshots" ALTER COLUMN "closed_by" DROP NOT NULL;
ALTER TABLE "month_snapshots" DROP CONSTRAINT "month_snapshots_reclose_needs_reason";
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_reclose_needs_reason"
  CHECK (("trigger"::text IN ('CLOSE', 'AUTO') AND "version" = 1)
    OR ("trigger"::text = 'RECLOSE' AND "version" > 1 AND btrim(coalesce("reason", '')) <> ''));
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_closed_by_person"
  CHECK (("trigger"::text = 'AUTO') = ("closed_by" IS NULL));

-- CreateTable
CREATE TABLE "month_reports" (
    "project_id" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "technical_issues" TEXT NOT NULL DEFAULT '',
    "actions_taken" TEXT NOT NULL DEFAULT '',
    "impact_notes" TEXT NOT NULL DEFAULT '',
    "auto_freeze_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,

    CONSTRAINT "month_reports_pkey" PRIMARY KEY ("project_id","month")
);

-- CreateTable
CREATE TABLE "month_report_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "version" INTEGER NOT NULL,
    "trigger" "SnapshotTrigger" NOT NULL,
    "reason" TEXT,
    "technical_issues" TEXT NOT NULL,
    "actions_taken" TEXT NOT NULL,
    "impact_notes" TEXT NOT NULL,
    "issues" JSONB NOT NULL,
    "checklist" JSONB NOT NULL,
    "frozen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "frozen_by" UUID,

    CONSTRAINT "month_report_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "month_reports_auto_freeze_on_idx" ON "month_reports"("auto_freeze_on");
CREATE UNIQUE INDEX "month_report_versions_project_id_month_version_key" ON "month_report_versions"("project_id", "month", "version");

-- AddForeignKey
ALTER TABLE "month_reports" ADD CONSTRAINT "month_reports_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constraints the app also enforces. The first written version of a month that was already closed is a RECLOSE.
ALTER TABLE "month_reports" ADD CONSTRAINT "month_reports_month_format" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_month_format" CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_version_positive" CHECK ("version" >= 1);
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_reclose_needs_reason"
  CHECK ("trigger"::text <> 'RECLOSE' OR btrim(coalesce("reason", '')) <> '');
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_frozen_by_person"
  CHECK (("trigger"::text = 'AUTO') = ("frozen_by" IS NULL));

-- Append-only, as the snapshots: no update; deleted only with the whole project.
CREATE TRIGGER "month_report_versions_append_only" BEFORE UPDATE OR DELETE ON "month_report_versions"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change_unless_purge"();

-- Row-level security (ADR-0019): drafts are for admins and the system; frozen reports for the project's members.
ALTER TABLE "month_reports" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "month_reports" FORCE ROW LEVEL SECURITY;
ALTER TABLE "month_report_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "month_report_versions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "month_reports_admin" ON "month_reports" FOR ALL
  USING ((SELECT "app_is_privileged"())) WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "month_report_versions_read" ON "month_report_versions" FOR SELECT
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));
CREATE POLICY "month_report_versions_insert" ON "month_report_versions" FOR INSERT
  WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "month_report_versions_purge" ON "month_report_versions" FOR DELETE
  USING ((SELECT "app_is_privileged"()));

-- D34 project delete: the frozen written reports go with the snapshots (drafts by the foreign key). Still returns the
-- number of snapshot versions.
CREATE OR REPLACE FUNCTION "app_purge_project_snapshots"(p_project_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "month_report_versions" WHERE "project_id" = p_project_id;
  DELETE FROM "month_snapshot_rows" sr USING "month_snapshots" s WHERE sr."snapshot_id" = s."id" AND s."project_id" = p_project_id;
  DELETE FROM "month_snapshots" WHERE "project_id" = p_project_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;

-- Grants of the runtime role (replaces the function of migration 20261214110000: the report tables added).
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
  REVOKE DELETE, TRUNCATE ON "corrections", "month_snapshots", "month_snapshot_rows", "month_report_versions" FROM innovo_app;
  GRANT SELECT, INSERT, UPDATE ON "corrections" TO innovo_app;
  GRANT SELECT, INSERT ON "month_snapshots", "month_snapshot_rows", "month_report_versions" TO innovo_app;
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
