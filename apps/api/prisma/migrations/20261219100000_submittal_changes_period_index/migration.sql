-- The Updates page reads the changes of one project since a moment; the new index also serves every lookup by project.
CREATE INDEX "submittal_changes_project_id_changed_at_idx" ON "submittal_changes"("project_id", "changed_at");
DROP INDEX "submittal_changes_project_id_idx";
