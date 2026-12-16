-- Issues (ADR-0017 amendment A1, 14 Dec 2026): an issue may name the projects it concerns (it stays visible company-wide),
-- records how it was solved and the actions taken, an Impact Log category, and when it was last closed.
ALTER TABLE "issues"
  ADD COLUMN "project_ids" UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN "category" TEXT,
  ADD COLUMN "resolution" TEXT,
  ADD COLUMN "actions_taken" TEXT,
  ADD COLUMN "closed_at" TIMESTAMPTZ(3);

-- Issues already closed: their last change is the best known closing time.
SELECT set_config('app.user_role', 'SYSTEM', false); -- FORCE ROW LEVEL SECURITY also binds the migration's role
UPDATE "issues" SET "closed_at" = "updated_at" WHERE "status" = 'CLOSED';
SELECT set_config('app.user_role', '', false);

CREATE INDEX "issues_project_ids_idx" ON "issues" USING GIN ("project_ids");
CREATE INDEX "issues_closed_at_idx" ON "issues" ("closed_at");
