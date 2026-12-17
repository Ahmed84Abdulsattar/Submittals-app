-- ADR-0027: the totals Excel saved on the Dashboard sheet of a file, beside the app's own figures for the same file before
-- corrections: {"excel": {...}, "app": {...}}. Written by the import; the comparison itself is computed on read.
-- NULL: an old-format file, a refused one, or a file imported before this column existed.
ALTER TABLE "source_files" ADD COLUMN "dashboard_figures" JSONB;
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_dashboard_figures_unified"
  CHECK ("dashboard_figures" IS NULL OR "source" = 'UNIFIED');
