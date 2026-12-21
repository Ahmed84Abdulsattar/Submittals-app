-- N3 (database review of 1.2.1): the sync state of the project list (`syncStatusOf`, projects/infrastructure/
-- prisma-project-figures.ts) picks the newest real run of each (project, log type, source) with
--   SELECT DISTINCT ON (project_id, log_type, source) ... FROM sync_runs
--   WHERE project_id = ANY($1) AND dry_run = false AND NOT (status::text = ANY($2))
--   ORDER BY project_id, log_type, source, started_at DESC, id DESC
-- The indexes so far were (file_id, started_at), (project_id, started_at) and (status), so PostgreSQL sorted every real run
-- of the listed projects, a number that grows with every SharePoint poll. This index has the query's order, so the newest
-- run of each log is read first. Partial with the query's own predicate: dry runs are never read there. Prisma cannot
-- express a partial index, so it lives here only (noted on the SyncRun model in schema.prisma). Nothing to grant.

-- CreateIndex
CREATE INDEX "sync_runs_newest_real_run_idx" ON "sync_runs"("project_id", "log_type", "source", "started_at" DESC, "id" DESC)
  WHERE "dry_run" = false;
