-- How current the figures are (December round, item 2): the age after which a project's Excel is shown as old, and when a
-- file was last seen to have left its watched SharePoint folder.

-- The days are a project setting, as the rejection target; every existing project starts with the default.
ALTER TABLE "projects" ADD COLUMN "excel_age_warning_days" INTEGER NOT NULL DEFAULT 7;
ALTER TABLE "projects" ADD CONSTRAINT "projects_excel_age_warning_days_range"
  CHECK ("excel_age_warning_days" BETWEEN 1 AND 365);

-- It is an administrative column: a member's upload may update the project, but never this setting.
CREATE OR REPLACE FUNCTION "projects_guard_privileged_columns"() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF (NEW."code", NEW."status", NEW."rejection_target", NEW."excel_age_warning_days", NEW."approved_at", NEW."approved_by", NEW."created_by")
     IS DISTINCT FROM
     (OLD."code", OLD."status", OLD."rejection_target", OLD."excel_age_warning_days", OLD."approved_at", OLD."approved_by", OLD."created_by")
     AND NOT ("app_is_privileged"() OR "app_is_trusted_role"()) THEN
    RAISE EXCEPTION 'projects: code, status, rejection target, Excel age and approval change only as ADMIN or SYSTEM'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$fn$;

-- Set by the SharePoint poll when the item was deleted or moved out of its folder, cleared when it is seen again. The data
-- of the file stays live. Only a SharePoint file can leave a folder.
ALTER TABLE "source_files" ADD COLUMN "missing_since" TIMESTAMPTZ(3);
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_missing_is_sharepoint"
  CHECK ("missing_since" IS NULL OR "sharepoint_item_id" IS NOT NULL);
