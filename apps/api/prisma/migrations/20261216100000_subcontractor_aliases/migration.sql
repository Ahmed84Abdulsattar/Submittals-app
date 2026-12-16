-- ADR-0015 A2: subcontractor names an admin merged by hand. Company-wide: rows written "from" count as "to" in every
-- live figure, filter and export. The Excel value of a row never changes; undoing a merge deletes its row here (who, when
-- and why stay in audit_log).

-- CreateTable
CREATE TABLE "subcontractor_aliases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "from_key" TEXT NOT NULL,
    "from_name" TEXT NOT NULL,
    "to_key" TEXT NOT NULL,
    "to_name" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subcontractor_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (a name is merged into one subcontractor only)
CREATE UNIQUE INDEX "subcontractor_aliases_from_key_key" ON "subcontractor_aliases"("from_key");
CREATE INDEX "subcontractor_aliases_to_key_idx" ON "subcontractor_aliases"("to_key");
CREATE INDEX "subcontractor_aliases_created_by_idx" ON "subcontractor_aliases"("created_by");

-- AddForeignKey
ALTER TABLE "subcontractor_aliases" ADD CONSTRAINT "subcontractor_aliases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Limits the app also enforces (contracts/src/subcontractor-merge.ts).
ALTER TABLE "subcontractor_aliases" ADD CONSTRAINT "subcontractor_aliases_two_names" CHECK ("from_key" <> "to_key");
ALTER TABLE "subcontractor_aliases" ADD CONSTRAINT "subcontractor_aliases_keys_not_blank"
  CHECK ("from_key" NOT IN ('', '(none)') AND "to_key" NOT IN ('', '(none)'));
ALTER TABLE "subcontractor_aliases" ADD CONSTRAINT "subcontractor_aliases_reason_length"
  CHECK (btrim("reason") <> '' AND char_length("reason") <= 1000);

-- A merge is one step deep: a merged name is never a target and a target is never merged, so no chain and no cycle can be
-- stored. The lock makes two admins merging at the same moment wait for each other, so the check sees the other's row.
CREATE FUNCTION "subcontractor_aliases_check_one_step"() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('subcontractor_aliases', 0));
  IF EXISTS (SELECT 1 FROM "subcontractor_aliases" a
      WHERE a."id" <> NEW."id" AND (a."from_key" = NEW."to_key" OR a."to_key" = NEW."from_key")) THEN
    RAISE EXCEPTION 'subcontractor merges are one step deep: % -> %', NEW."from_key", NEW."to_key" USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "subcontractor_aliases_one_step" BEFORE INSERT OR UPDATE ON "subcontractor_aliases"
  FOR EACH ROW EXECUTE FUNCTION "subcontractor_aliases_check_one_step"();

-- Row-level security (ADR-0019): every signed-in user reads (their figures depend on it), admins write.
ALTER TABLE "subcontractor_aliases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subcontractor_aliases" FORCE ROW LEVEL SECURITY;
CREATE POLICY "subcontractor_aliases_read" ON "subcontractor_aliases" FOR SELECT
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "subcontractor_aliases_insert_admin" ON "subcontractor_aliases" FOR INSERT
  WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "subcontractor_aliases_delete_admin" ON "subcontractor_aliases" FOR DELETE
  USING ((SELECT "app_is_privileged"()));

-- Grants of the runtime role (replaces the function of migration 20261215110000: subcontractor_aliases added).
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
  -- A merge of subcontractor names is added and undone, never changed.
  GRANT SELECT, INSERT, DELETE ON "subcontractor_aliases" TO innovo_app;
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
