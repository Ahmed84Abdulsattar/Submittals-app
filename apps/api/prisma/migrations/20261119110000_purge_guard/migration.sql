-- D32 file purge and admin project delete: corrections and month snapshots stay append-only except inside a purge
-- transaction that sets app.purge = 'on' (set_config(..., true) = transaction-local). UPDATE stays forbidden; audit_log
-- keeps the strict forbid_change trigger.
CREATE FUNCTION "forbid_change_unless_purge"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND coalesce(current_setting('app.purge', true), '') = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$fn$;

DROP TRIGGER "corrections_no_delete" ON "corrections";
CREATE TRIGGER "corrections_no_delete" BEFORE DELETE ON "corrections"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change_unless_purge"();

DROP TRIGGER "month_snapshots_append_only" ON "month_snapshots";
CREATE TRIGGER "month_snapshots_append_only" BEFORE UPDATE OR DELETE ON "month_snapshots"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change_unless_purge"();

DROP TRIGGER "month_snapshot_rows_append_only" ON "month_snapshot_rows";
CREATE TRIGGER "month_snapshot_rows_append_only" BEFORE UPDATE OR DELETE ON "month_snapshot_rows"
  FOR EACH ROW EXECUTE FUNCTION "forbid_change_unless_purge"();
