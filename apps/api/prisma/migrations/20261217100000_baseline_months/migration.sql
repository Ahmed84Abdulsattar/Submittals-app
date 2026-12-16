-- ADR-0010 A5 (owner decision 15 Dec 2026): old months of a project closed together when it starts with the app.

-- AlterEnum (the new value is not used in this transaction: the checks below compare text)
ALTER TYPE "SnapshotTrigger" ADD VALUE 'BASELINE' BEFORE 'RECLOSE';

-- A baseline is a first version, made by a person (month_snapshots_closed_by_person), with a reason.
ALTER TABLE "month_snapshots" DROP CONSTRAINT "month_snapshots_reclose_needs_reason";
ALTER TABLE "month_snapshots" ADD CONSTRAINT "month_snapshots_reclose_needs_reason"
  CHECK (("trigger"::text IN ('CLOSE', 'AUTO') AND "version" = 1)
    OR ("trigger"::text = 'BASELINE' AND "version" = 1 AND btrim(coalesce("reason", '')) <> '')
    OR ("trigger"::text = 'RECLOSE' AND "version" > 1 AND btrim(coalesce("reason", '')) <> ''));
ALTER TABLE "month_report_versions" DROP CONSTRAINT "month_report_versions_reclose_needs_reason";
ALTER TABLE "month_report_versions" ADD CONSTRAINT "month_report_versions_reclose_needs_reason"
  CHECK ("trigger"::text NOT IN ('RECLOSE', 'BASELINE') OR btrim(coalesce("reason", '')) <> '');
