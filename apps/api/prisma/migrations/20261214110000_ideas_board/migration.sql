-- ADR-0021 (owner decision 14 Dec 2026): the Ideas board. Company-wide (no project): an idea, its flat comments and one
-- vote per user. Comments and votes go with their idea.

-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('NEW', 'UNDER_REVIEW', 'ACCEPTED', 'DONE', 'REJECTED');

-- CreateTable
CREATE TABLE "ideas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT,
    "status" "IdeaStatus" NOT NULL DEFAULT 'NEW',
    "status_note" TEXT,
    "author_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "ideas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idea_comments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "idea_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idea_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idea_votes" (
    "idea_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idea_votes_pkey" PRIMARY KEY ("idea_id","user_id")
);

-- CreateIndex
CREATE INDEX "ideas_created_at_id_idx" ON "ideas"("created_at" DESC, "id");
CREATE INDEX "ideas_status_idx" ON "ideas"("status");
CREATE INDEX "ideas_author_id_idx" ON "ideas"("author_id");
CREATE INDEX "ideas_title_idx" ON "ideas" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "idea_comments_idea_id_created_at_id_idx" ON "idea_comments"("idea_id", "created_at", "id");
CREATE INDEX "idea_comments_author_id_idx" ON "idea_comments"("author_id");
CREATE INDEX "idea_votes_user_id_idx" ON "idea_votes"("user_id");

-- AddForeignKey
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "idea_votes" ADD CONSTRAINT "idea_votes_idea_id_fkey" FOREIGN KEY ("idea_id") REFERENCES "ideas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "idea_votes" ADD CONSTRAINT "idea_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Length limits the app also enforces (contracts/src/idea.ts).
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_title_length" CHECK (char_length("title") BETWEEN 1 AND 200);
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_description_length" CHECK (char_length("description") BETWEEN 1 AND 4000);
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_category_length" CHECK ("category" IS NULL OR char_length("category") BETWEEN 1 AND 60);
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_status_note_length" CHECK ("status_note" IS NULL OR char_length("status_note") <= 1000);
ALTER TABLE "idea_comments" ADD CONSTRAINT "idea_comments_text_length" CHECK (char_length("text") BETWEEN 1 AND 2000);

-- Row-level security (ADR-0019), as for the other company-wide tables: signed-in users only. Who may edit, delete or
-- set the status is decided by the application. A vote is written and removed only by its own user.
ALTER TABLE "ideas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ideas" FORCE ROW LEVEL SECURITY;
ALTER TABLE "idea_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idea_comments" FORCE ROW LEVEL SECURITY;
ALTER TABLE "idea_votes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "idea_votes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "ideas_signed_in" ON "ideas" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "idea_comments_signed_in" ON "idea_comments" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "idea_votes_read" ON "idea_votes" FOR SELECT
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "idea_votes_insert_own" ON "idea_votes" FOR INSERT
  WITH CHECK ((SELECT "app_is_signed_in"()) AND "user_id" = (SELECT "app_user_id"()));
CREATE POLICY "idea_votes_delete_own" ON "idea_votes" FOR DELETE
  USING ((SELECT "app_is_signed_in"()) AND "user_id" = (SELECT "app_user_id"()));

-- Grants of the runtime role (replaces the function of migration 20261125110000: the ideas tables added).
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
    "submittal_rows", "comments", "attachments", "issues", "integration_state", "lessons", "ideas", "idea_comments"
    TO innovo_app;
  -- Votes are added and taken back, never changed.
  GRANT SELECT, INSERT, DELETE ON "idea_votes" TO innovo_app;
  GRANT SELECT, INSERT, DELETE ON "login_attempts" TO innovo_app;
  -- Append-only: corrections are updated (status changes) but never deleted; snapshots are only inserted and read.
  -- Purges go through the app_purge_* functions (c).
  REVOKE DELETE, TRUNCATE ON "corrections", "month_snapshots", "month_snapshot_rows" FROM innovo_app;
  GRANT SELECT, INSERT, UPDATE ON "corrections" TO innovo_app;
  GRANT SELECT, INSERT ON "month_snapshots", "month_snapshot_rows" TO innovo_app;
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
