-- D46, ADR-0017 B: issues (Area of Concern, Impact Log) and lessons learned are company-wide. Expand only: project_id
-- becomes nullable and is kept as a hidden link (existing values untouched, new rows store NULL). Deleting a project no
-- longer blocks on (issues, was RESTRICT) or deletes (lessons, was CASCADE) these rows: the FK sets project_id to NULL.
-- The list indexes lose their project prefix; (project_id) stays indexed for the FK.

-- issues
ALTER TABLE "issues" ALTER COLUMN "project_id" DROP NOT NULL;
ALTER TABLE "issues" DROP CONSTRAINT "issues_project_id_fkey";
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX "issues_project_id_type_status_idx";
DROP INDEX "issues_project_id_target_date_idx";
CREATE INDEX "issues_type_status_idx" ON "issues"("type", "status");
CREATE INDEX "issues_target_date_idx" ON "issues"("target_date");
CREATE INDEX "issues_project_id_idx" ON "issues"("project_id");

-- lessons
ALTER TABLE "lessons" ALTER COLUMN "project_id" DROP NOT NULL;
ALTER TABLE "lessons" DROP CONSTRAINT "lessons_project_id_fkey";
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX "lessons_project_id_date_id_idx";
CREATE INDEX "lessons_date_id_idx" ON "lessons"("date" DESC, "id");
CREATE INDEX "lessons_project_id_idx" ON "lessons"("project_id");
