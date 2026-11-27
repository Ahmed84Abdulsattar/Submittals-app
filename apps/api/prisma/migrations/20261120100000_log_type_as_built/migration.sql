-- As Built (AB) is a third log type (D41, ADR-0015): its own file per project, exactly the Shop Drawing template's columns
-- and rules (sheet "AB Log"), counted separately like SD and MS. Expand only: existing SD / MS rows are unchanged.

-- A new enum value cannot be USED in the transaction that adds it, so nothing below names 'AB'.
ALTER TYPE "LogType" ADD VALUE IF NOT EXISTS 'AB';

-- AB has the SD columns, locations included: only the MS log has no location columns (docs/05). Same meaning for SD and MS
-- as the constraint it replaces (which allowed locations on SD only).
ALTER TABLE "submittal_rows" DROP CONSTRAINT "submittal_rows_ms_has_no_location";
ALTER TABLE "submittal_rows" ADD CONSTRAINT "submittal_rows_ms_has_no_location"
  CHECK ("log_type" <> 'MS' OR ("location_1" IS NULL AND "location_2" IS NULL AND "location_3" IS NULL));

-- Subcontractor drill-down (D42): one subcontractor's rows across every project for one log type. The existing
-- (project_id, log_type, subcontractor) index starts with the project, so it cannot serve a cross-project lookup.
-- Name normalisation (case, spaces, punctuation) stays in packages/domain (subcontractorKey): the application resolves the
-- key to the raw names it covers and queries log_type = $1 AND subcontractor = ANY($2).
CREATE INDEX "submittal_rows_log_type_subcontractor_project_id_idx" ON "submittal_rows"("log_type", "subcontractor", "project_id");
