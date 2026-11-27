-- Constraints, partial indexes, triggers and the reporting views that Prisma cannot express (docs/data/database.md).
-- Data-quality rules of the Excel (Date Returned before Date Submitted, unknown codes, ...) are NOT constraints: they are
-- row warnings, because the Excel is the master and its rows must still load (ADR-0007).

-- ---------------------------------------------------------------------------------------------------------------------
-- Identity and project constraints
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE "users" ADD CONSTRAINT "users_email_lowercase" CHECK ("email" = lower("email"));
ALTER TABLE "users" ADD CONSTRAINT "users_failed_login_count_nonneg" CHECK ("failed_login_count" >= 0);

-- Project Code is unique case-insensitively (i128 = I128).
CREATE UNIQUE INDEX "projects_code_lower_key" ON "projects" (lower("code"));
ALTER TABLE "projects" ADD CONSTRAINT "projects_review_days_positive"
  CHECK ("review_days_rev0" >= 1 AND "review_days_resubmission" >= 1);
ALTER TABLE "projects" ADD CONSTRAINT "projects_rejection_target_range"
  CHECK ("rejection_target" >= 0 AND "rejection_target" <= 1);

ALTER TABLE "location_values" ADD CONSTRAINT "location_values_line_range" CHECK ("line" BETWEEN 1 AND 3);

-- Template-default sets have no project and scope_key TEMPLATE; project sets are keyed by the project id
-- (unique (template_version_id, scope_key) comes from the schema).
ALTER TABLE "reference_sets" ADD CONSTRAINT "reference_sets_scope_matches_project"
  CHECK (("project_id" IS NULL AND "scope_key" = 'TEMPLATE')
    OR ("project_id" IS NOT NULL AND "project_id"::text = "scope_key"));

-- ---------------------------------------------------------------------------------------------------------------------
-- Source files and sync
-- ---------------------------------------------------------------------------------------------------------------------
-- One ACTIVE unified file per project and log type (confirmed, Q3); legacy files are not limited.
CREATE UNIQUE INDEX "source_files_one_active_unified" ON "source_files" ("project_id", "log_type")
  WHERE "source" = 'UNIFIED' AND "status" = 'ACTIVE' AND "project_id" IS NOT NULL;
-- A SharePoint item is one file.
CREATE UNIQUE INDEX "source_files_sharepoint_item_key" ON "source_files" ("sharepoint_item_id")
  WHERE "sharepoint_item_id" IS NOT NULL;
-- Legacy files are uploaded manually, never from SharePoint (ADR-0011).
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_legacy_is_upload"
  CHECK ("source" = 'UNIFIED' OR "origin" = 'LEGACY_UPLOAD');

-- At most one run per file is executing at a time.
CREATE UNIQUE INDEX "sync_runs_one_running_per_file" ON "sync_runs" ("file_id") WHERE "status" = 'RUNNING';

-- ---------------------------------------------------------------------------------------------------------------------
-- Submittal rows
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_rev_nonneg" CHECK ("rev" >= 0);
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_dup_seq_nonneg" CHECK ("dup_seq" >= 0);
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_row_number_positive" CHECK ("row_number" >= 1);
-- The MS log has no location columns (docs/05).
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_ms_has_no_location"
  CHECK ("log_type" = 'SD' OR ("location_1" IS NULL AND "location_2" IS NULL AND "location_3" IS NULL));
-- Only legacy rows are calculated / retired (ADR-0011); unified rows carry the Excel Overdue Days.
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_overdue_source_matches_source"
  CHECK (("source" = 'LEGACY' AND "overdue_source" = 'CALCULATED') OR ("source" = 'UNIFIED' AND "overdue_source" = 'EXCEL'));
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_retired_is_legacy"
  CHECK ("retired_at" IS NULL OR "source" = 'LEGACY');

-- Hot path: KPI scans and the default register read only live latest rows (not removed, not retired).
CREATE INDEX "submittal_rows_live_latest_idx" ON "submittal_rows" ("project_id", "log_type", "status", "discipline", "group_name")
  WHERE "revision_state" = 'L' AND "removed_at" IS NULL AND "retired_at" IS NULL;
CREATE INDEX "submittal_rows_live_overdue_idx" ON "submittal_rows" ("project_id", "log_type")
  WHERE "revision_state" = 'L' AND "removed_at" IS NULL AND "retired_at" IS NULL AND "overdue_days" > 0;
-- Rows of a file that are still present (soft-removal diff of a sync).
CREATE INDEX "submittal_rows_present_in_file_idx" ON "submittal_rows" ("source_file_id", "row_key") WHERE "removed_at" IS NULL;

-- search_text feeds the pg_trgm index (ILIKE '%text%' on ref, title, description, item, drawing, subcontractor).
CREATE FUNCTION "submittal_rows_set_search_text"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  NEW."search_text" := concat_ws(' ', NEW."submittal_ref", NEW."title", NEW."drawing_no", NEW."drawing_title",
    NEW."material_item", NEW."material_description", NEW."manufacturer", NEW."subcontractor", NEW."remarks");
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "submittal_rows_search_text" BEFORE INSERT OR UPDATE ON "submittal_rows"
  FOR EACH ROW EXECUTE FUNCTION "submittal_rows_set_search_text"();

-- ---------------------------------------------------------------------------------------------------------------------
-- Corrections, comments, attachments, snapshots
-- ---------------------------------------------------------------------------------------------------------------------
-- One open correction per row + field (ADR-0012).
CREATE UNIQUE INDEX "corrections_one_open_per_field" ON "corrections" ("submittal_id", "field")
  WHERE "status" IN ('ACTIVE', 'CONFLICT');
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_reason_required" CHECK (btrim("reason") <> '');
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_identity_fields_forbidden"
  CHECK ("field" NOT IN ('submittalRef', 'rev'));
ALTER TABLE "comments" ADD CONSTRAINT "comments_body_not_empty" CHECK (btrim("body") <> '');
-- MAX_ATTACHMENT_BYTES = 10 MB (packages/contracts).
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_range" CHECK ("size_bytes" BETWEEN 0 AND 10485760);

ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_month_format"
  CHECK ("month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_version_positive" CHECK ("version" >= 1);
-- Re-close needs a reason (ADR-0010 A1); the first close is version 1.
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_reclose_needs_reason"
  CHECK (("trigger" = 'CLOSE' AND "version" = 1) OR ("trigger" = 'RECLOSE' AND "version" > 1 AND btrim(coalesce("reason", '')) <> ''));

-- Append-only tables: no UPDATE, no DELETE (ADR-0010 no update or delete path; audit trail).
CREATE FUNCTION "forbid_change"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$fn$;
CREATE TRIGGER "audit_log_append_only" BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change"();
CREATE TRIGGER "month_snapshots_append_only" BEFORE UPDATE OR DELETE ON "month_snapshots"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change"();
CREATE TRIGGER "month_snapshot_rows_append_only" BEFORE UPDATE OR DELETE ON "month_snapshot_rows"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change"();
-- Corrections change status in place (ACTIVE -> RESOLVED ...) but are never deleted.
CREATE TRIGGER "corrections_no_delete" BEFORE DELETE ON "corrections"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change"();

-- ---------------------------------------------------------------------------------------------------------------------
-- Reporting: effective values (ADR-0012), status buckets, KPI read models (ADR-0009)
-- ---------------------------------------------------------------------------------------------------------------------
-- Status code -> KPI bucket for a project: its own Lists sheet if it has status codes, else the template default.
CREATE VIEW "v_project_status_codes" AS
SELECT p."id" AS "project_id", sc."code", sc."category", sc."in_distribution"
FROM "projects" p
JOIN LATERAL (
  SELECT rs."id"
  FROM "reference_sets" rs
  WHERE rs."template_version_id" = p."template_version_id"
    AND rs."scope_key" IN ('TEMPLATE', p."id"::text)
    AND EXISTS (SELECT 1 FROM "status_codes" s WHERE s."reference_set_id" = rs."id")
  ORDER BY (rs."scope_key" = 'TEMPLATE') ASC
  LIMIT 1
) pick ON true
JOIN "status_codes" sc ON sc."reference_set_id" = pick."id";

-- Live rows (not soft-removed, not retired) with the corrected (effective) value of every column a KPI or filter uses.
-- A correction to null is honoured (jsonb key present, value null). The stored columns stay the Excel values.
CREATE VIEW "v_submittal_effective" AS
SELECT
  r."id", r."project_id", r."log_type", r."source", r."source_file_id", r."submittal_ref", r."rev",
  r."revision_state", r."status", r."discipline", r."group_name",
  CASE WHEN r."overrides" ? 'subcontractor' THEN r."overrides"->>'subcontractor' ELSE r."subcontractor" END AS "subcontractor",
  CASE WHEN r."overrides" ? 'category' THEN r."overrides"->>'category' ELSE r."category" END AS "category",
  CASE WHEN r."overrides" ? 'materialItem' THEN r."overrides"->>'materialItem' ELSE r."material_item" END AS "material_item",
  CASE WHEN r."overrides" ? 'location1' THEN r."overrides"->>'location1' ELSE r."location_1" END AS "location_1",
  CASE WHEN r."overrides" ? 'location2' THEN r."overrides"->>'location2' ELSE r."location_2" END AS "location_2",
  CASE WHEN r."overrides" ? 'location3' THEN r."overrides"->>'location3' ELSE r."location_3" END AS "location_3",
  CASE WHEN r."overrides" ? 'consultantCode' THEN r."overrides"->>'consultantCode' ELSE r."consultant_code" END AS "consultant_code",
  CASE WHEN r."overrides" ? 'plannedSubmissionDate' THEN (r."overrides"->>'plannedSubmissionDate')::date
       ELSE r."planned_submission_date" END AS "planned_submission_date",
  CASE WHEN r."overrides" ? 'dateSubmitted' THEN (r."overrides"->>'dateSubmitted')::date ELSE r."date_submitted" END AS "date_submitted",
  CASE WHEN r."overrides" ? 'dateReturned' THEN (r."overrides"->>'dateReturned')::date ELSE r."date_returned" END AS "date_returned",
  CASE WHEN r."overrides" ? 'overdueDays' THEN (r."overrides"->>'overdueDays')::int ELSE r."overdue_days" END AS "overdue_days",
  r."overdue_source", r."overrides" <> '{}'::jsonb AS "corrected_in_app"
FROM "submittal_rows" r
WHERE r."removed_at" IS NULL AND r."retired_at" IS NULL;

-- KPI counts of the LATEST rows (revision_state L) per project, log type, discipline, group, subcontractor and status.
-- Empty dimensions are '' (a materialized view needs non-null unique columns for CONCURRENTLY refresh).
-- Rates are never computed here (CONTRIBUTING.md 4.6): the app turns these counts into rates in packages/domain.
CREATE MATERIALIZED VIEW "mv_kpi_latest" AS
SELECT
  e."project_id", e."log_type",
  coalesce(e."discipline", '') AS "discipline",
  coalesce(e."group_name", '') AS "group_name",
  coalesce(e."subcontractor", '') AS "subcontractor",
  coalesce(e."status", '') AS "status",
  coalesce(sc."category"::text, '') AS "kpi_category",
  count(*)::int AS "rows",
  count(*) FILTER (WHERE e."overdue_days" > 0)::int AS "overdue_rows",
  count(*) FILTER (WHERE e."date_submitted" IS NOT NULL AND e."date_returned" IS NULL)::int AS "awaiting_return_rows"
FROM "v_submittal_effective" e
LEFT JOIN "v_project_status_codes" sc ON sc."project_id" = e."project_id" AND sc."code" = e."status"
WHERE e."revision_state" = 'L'
GROUP BY e."project_id", e."log_type", 3, 4, 5, 6, 7
WITH DATA;
CREATE UNIQUE INDEX "mv_kpi_latest_key" ON "mv_kpi_latest" ("project_id", "log_type", "discipline", "group_name", "subcontractor", "status");

-- Monthly progress follows the template, not the L-only rule (docs/05 section 5): every revision counts.
-- Submitted = rows with Date Submitted in the month; Approved = rows whose status is in the APPROVED bucket with
-- Date Returned in the month. The cumulative approval % is computed in packages/domain from these two series.
CREATE MATERIALIZED VIEW "mv_kpi_monthly" AS
SELECT "project_id", "log_type", "month", sum("submitted")::int AS "submitted", sum("approved")::int AS "approved"
FROM (
  SELECT e."project_id", e."log_type", date_trunc('month', e."date_submitted")::date AS "month", 1 AS "submitted", 0 AS "approved"
  FROM "v_submittal_effective" e
  WHERE e."date_submitted" IS NOT NULL
  UNION ALL
  SELECT e."project_id", e."log_type", date_trunc('month', e."date_returned")::date, 0, 1
  FROM "v_submittal_effective" e
  JOIN "v_project_status_codes" sc ON sc."project_id" = e."project_id" AND sc."code" = e."status" AND sc."category" = 'APPROVED'
  WHERE e."date_returned" IS NOT NULL
) m
GROUP BY "project_id", "log_type", "month"
WITH DATA;
CREATE UNIQUE INDEX "mv_kpi_monthly_key" ON "mv_kpi_monthly" ("project_id", "log_type", "month");

-- Called by the sync module in the same job after every applied run, correction and snapshot-relevant change.
CREATE FUNCTION "refresh_kpi_views"() RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY "mv_kpi_latest";
  REFRESH MATERIALIZED VIEW CONCURRENTLY "mv_kpi_monthly";
END
$fn$;
