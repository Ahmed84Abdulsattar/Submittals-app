-- D32-D35: ARCHIVED projects, rows held for review (D33), accepted-with-missing-data flag, undone files (D31). Expand only.
ALTER TYPE "ProjectStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';

CREATE TYPE "ReviewDecision" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

ALTER TABLE "source_files" ADD COLUMN "undone_at" TIMESTAMPTZ(3);

ALTER TABLE "submittal_rows"
  ADD COLUMN "accepted_with_missing_data" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "missing_fields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "review_rows" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "file_id" UUID NOT NULL,
  "sync_run_id" UUID NOT NULL,
  "project_id" UUID,
  "log_type" "LogType" NOT NULL,
  "sheet" TEXT NOT NULL DEFAULT '',
  "row_number" INTEGER NOT NULL,
  "ref" TEXT NOT NULL,
  "rev" INTEGER,
  "missing" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "payload" JSONB NOT NULL,
  "payload_hash" TEXT NOT NULL,
  "decision" "ReviewDecision" NOT NULL DEFAULT 'PENDING',
  "decided_by" UUID,
  "decided_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  CONSTRAINT "review_rows_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "review_rows_file_id_decision_idx" ON "review_rows"("file_id", "decision");
CREATE INDEX "review_rows_project_id_log_type_ref_rev_payload_hash_idx" ON "review_rows"("project_id", "log_type", "ref", "rev", "payload_hash");
CREATE INDEX "review_rows_sync_run_id_idx" ON "review_rows"("sync_run_id");
ALTER TABLE "review_rows" ADD CONSTRAINT "review_rows_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_rows" ADD CONSTRAINT "review_rows_sync_run_id_fkey" FOREIGN KEY ("sync_run_id") REFERENCES "sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "review_rows" ADD CONSTRAINT "review_rows_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
