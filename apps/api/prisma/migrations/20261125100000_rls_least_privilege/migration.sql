-- ADR-0019 (D59 b + c): database least privilege and row-level security.
--
-- Roles: the migrator owns every object and runs this file; the runtime logins of the api and the worker are members of
-- the NOLOGIN group role "innovo_app", which gets data privileges only (no DDL, no TRUNCATE, audit_log insert + select).
-- Policies read two transaction-local settings the API sets at the start of every transaction (src/database):
--   app.user_id   = the signed-in user's id ('' when none)
--   app.user_role = ADMIN | TECHNICAL_MANAGER | ENGINEER | VIEWER | SYSTEM (worker, jobs, sync) | AUTH (sign-in) | ''
-- No settings = no rows (fail closed). ADMIN and SYSTEM see every row by explicit policy (no BYPASSRLS role needed, so
-- the design works on Azure Database for PostgreSQL Flexible Server, where the admin is not a superuser).
-- Every table FORCEs row-level security, so the owner (migrator) is filtered too: maintenance SQL run as the migrator
-- must first run SET app.user_role = 'SYSTEM' (the seed does it through a connection option).

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Runtime group role (created here where the migrator may create roles: local, CI, on-prem; on Azure the go-live
--    script docs/ops/db-roles.sql creates it, then SELECT app_grant_runtime_privileges() applies the grants below).
-- ---------------------------------------------------------------------------------------------------------------------
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_app') THEN
    BEGIN
      CREATE ROLE innovo_app NOLOGIN;
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'innovo_app not created (no CREATEROLE): run docs/ops/db-roles.sql, then SELECT app_grant_runtime_privileges();';
    END;
  END IF;
END
$roles$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Context helpers (STABLE: policies call them as (SELECT f()), evaluated once per statement as an InitPlan)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION "app_user_id"() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$fn$;

CREATE FUNCTION "app_user_role"() RETURNS text LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT coalesce(current_setting('app.user_role', true), '')
$fn$;

-- ADMIN and SYSTEM: every project.
CREATE FUNCTION "app_is_privileged"() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT "app_user_role"() IN ('ADMIN', 'SYSTEM')
$fn$;

-- A superuser or BYPASSRLS role (local / on-prem administration, test fixtures): row-level security does not apply to
-- it, and the triggers below that check the context let it through as well.
CREATE FUNCTION "app_is_trusted_role"() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT coalesce((SELECT r."rolsuper" OR r."rolbypassrls" FROM pg_roles r WHERE r."rolname" = current_user), false)
$fn$;

-- A signed-in user of any role (company-wide data: issues, lessons, the user directory, template lists).
CREATE FUNCTION "app_is_signed_in"() RETURNS boolean LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT "app_user_id"() IS NOT NULL AND "app_user_role"() IN ('ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER')
$fn$;

-- The ACTIVE projects the user is a member of (PENDING and ARCHIVED projects are admins only, as at the API edge).
-- Runs under the policies of project_members (own rows) and projects (no call back into this function: no recursion).
CREATE FUNCTION "app_member_project_ids"() RETURNS uuid[] LANGUAGE sql STABLE PARALLEL SAFE AS $fn$
  SELECT coalesce(array_agg(m."project_id"), '{}'::uuid[])
  FROM "project_members" m
  JOIN "projects" p ON p."id" = m."project_id" AND p."status" = 'ACTIVE'
  WHERE m."user_id" = "app_user_id"()
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Enable + force row-level security on every table
-- ---------------------------------------------------------------------------------------------------------------------
DO $enable$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'sessions', 'login_attempts', 'template_versions', 'reference_sets', 'disciplines', 'discipline_variants',
    'category_groups', 'categories', 'material_items', 'status_codes', 'mapping_profiles', 'projects', 'project_images',
    'project_members', 'location_values', 'source_files', 'sync_runs', 'sync_holds', 'row_warnings', 'review_rows',
    'skipped_rows', 'submittal_rows', 'corrections', 'comments', 'attachments', 'issues', 'month_snapshots',
    'month_snapshot_rows', 'integration_state', 'audit_log', 'lessons'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END
$enable$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Policies. Shorthands used below:
--    PRIV   = (SELECT app_is_privileged())                       ADMIN or SYSTEM
--    MEMBER = project_id = ANY ((SELECT app_member_project_ids())::uuid[]) one of the user's active projects
--    SIGNED = (SELECT app_is_signed_in())                         any signed-in user
--    AUTH   = (SELECT app_user_role()) = 'AUTH'                   sign-in in progress (identity tables only)
-- ---------------------------------------------------------------------------------------------------------------------

-- Projects and membership --------------------------------------------------------------------------------------------
CREATE POLICY "projects_read" ON "projects" FOR SELECT USING (
  (SELECT "app_is_privileged"())
  OR ("status" = 'ACTIVE' AND EXISTS (
    SELECT 1 FROM "project_members" m WHERE m."project_id" = "projects"."id" AND m."user_id" = (SELECT "app_user_id"()))));
CREATE POLICY "projects_insert" ON "projects" FOR INSERT WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "projects_update" ON "projects" FOR UPDATE USING ((SELECT "app_is_privileged"()))
  WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "projects_delete" ON "projects" FOR DELETE USING ((SELECT "app_is_privileged"()));

CREATE POLICY "project_members_read" ON "project_members" FOR SELECT USING (
  (SELECT "app_is_privileged"()) OR "user_id" = (SELECT "app_user_id"()));
CREATE POLICY "project_members_insert" ON "project_members" FOR INSERT WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "project_members_update" ON "project_members" FOR UPDATE USING ((SELECT "app_is_privileged"()))
  WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "project_members_delete" ON "project_members" FOR DELETE USING ((SELECT "app_is_privileged"()));

-- Project data: members of the project (read and write; the API's permission check decides what a role may do) -------
DO $project_data$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'location_values', 'project_images', 'submittal_rows', 'corrections', 'comments', 'attachments', 'month_snapshots'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])) '
      'WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))',
      t || '_project', t);
  END LOOP;
END
$project_data$;

-- Files and runs: the project's members; a file whose Project Code is not resolved yet only its uploader -------------
CREATE POLICY "source_files_project" ON "source_files" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])
         OR ("project_id" IS NULL AND "created_by" = (SELECT "app_user_id"())))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])
         OR ("project_id" IS NULL AND "created_by" = (SELECT "app_user_id"())));
CREATE POLICY "sync_runs_project" ON "sync_runs" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])
         OR ("project_id" IS NULL AND "created_by" = (SELECT "app_user_id"())))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])
         OR ("project_id" IS NULL AND "created_by" = (SELECT "app_user_id"())));

-- Children of a run: visible when the run is (the sync_runs policy applies inside the sub-select).
DO $run_children$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sync_holds', 'row_warnings', 'skipped_rows', 'review_rows'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL '
      'USING ((SELECT "app_is_privileged"()) OR EXISTS (SELECT 1 FROM "sync_runs" r WHERE r."id" = %I."sync_run_id")) '
      'WITH CHECK ((SELECT "app_is_privileged"()) OR EXISTS (SELECT 1 FROM "sync_runs" r WHERE r."id" = %I."sync_run_id"))',
      t || '_run', t, t, t);
  END LOOP;
END
$run_children$;

CREATE POLICY "month_snapshot_rows_snapshot" ON "month_snapshot_rows" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR EXISTS (SELECT 1 FROM "month_snapshots" s WHERE s."id" = "month_snapshot_rows"."snapshot_id"))
  WITH CHECK ((SELECT "app_is_privileged"()) OR EXISTS (SELECT 1 FROM "month_snapshots" s WHERE s."id" = "month_snapshot_rows"."snapshot_id"));

-- Reference lists: template sets for every signed-in user, a project's own set for its members; written by sync/seed --
CREATE POLICY "reference_sets_read" ON "reference_sets" FOR SELECT USING (
  (SELECT "app_is_privileged"())
  OR ("project_id" IS NULL AND (SELECT "app_is_signed_in"()))
  OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));
CREATE POLICY "template_versions_read" ON "template_versions" FOR SELECT USING (
  (SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "mapping_profiles_read" ON "mapping_profiles" FOR SELECT USING (
  (SELECT "app_is_privileged"())
  OR ((SELECT "app_is_signed_in"()) AND ("project_code" IS NULL OR EXISTS (
    SELECT 1 FROM "projects" p WHERE lower(p."code") = lower("mapping_profiles"."project_code")))));

DO $reference_lists$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['disciplines', 'discipline_variants', 'category_groups', 'categories', 'material_items', 'status_codes'] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING ((SELECT "app_is_privileged"()) '
      'OR EXISTS (SELECT 1 FROM "reference_sets" s WHERE s."id" = %I."reference_set_id"))',
      t || '_read', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY[
    'reference_sets', 'template_versions', 'mapping_profiles', 'disciplines', 'discipline_variants', 'category_groups',
    'categories', 'material_items', 'status_codes'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK ((SELECT "app_is_privileged"()))', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING ((SELECT "app_is_privileged"())) WITH CHECK ((SELECT "app_is_privileged"()))', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR DELETE USING ((SELECT "app_is_privileged"()))', t || '_delete', t);
  END LOOP;
END
$reference_lists$;

-- Company-wide app data (D46): every signed-in user ----------------------------------------------------------------
CREATE POLICY "issues_signed_in" ON "issues" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "lessons_signed_in" ON "lessons" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));

-- Identity (ADR-0013) -------------------------------------------------------------------------------------------------
-- The directory (names of authors, uploaders, members) is readable by signed-in users and by the sign-in itself; a
-- user changes only their own row (password, last login); creating and deleting accounts is admin work.
CREATE POLICY "users_read" ON "users" FOR SELECT USING (
  (SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()) OR (SELECT "app_user_role"()) = 'AUTH');
CREATE POLICY "users_insert" ON "users" FOR INSERT WITH CHECK ((SELECT "app_is_privileged"()));
CREATE POLICY "users_update" ON "users" FOR UPDATE
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "id" = (SELECT "app_user_id"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "id" = (SELECT "app_user_id"()));
CREATE POLICY "users_delete" ON "users" FOR DELETE USING ((SELECT "app_is_privileged"()));

-- Role, status and e-mail change only in an ADMIN or SYSTEM context (a user's own-row UPDATE cannot promote itself).
CREATE FUNCTION "users_guard_privileged_columns"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF (NEW."role", NEW."status", NEW."email") IS DISTINCT FROM (OLD."role", OLD."status", OLD."email")
     AND NOT ("app_is_privileged"() OR "app_is_trusted_role"()) THEN
    RAISE EXCEPTION 'users: role, status and email change only as ADMIN or SYSTEM' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "users_guard_privileged_columns" BEFORE UPDATE ON "users"
  FOR EACH ROW EXECUTE FUNCTION "users_guard_privileged_columns"();

CREATE POLICY "sessions_own" ON "sessions" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "user_id" = (SELECT "app_user_id"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "user_id" = (SELECT "app_user_id"()));

-- A user reads their own attempts too: an INSERT ... RETURNING (every Prisma create) must see the row it wrote.
CREATE POLICY "login_attempts_read" ON "login_attempts" FOR SELECT USING (
  (SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "user_id" = (SELECT "app_user_id"()));
CREATE POLICY "login_attempts_insert" ON "login_attempts" FOR INSERT WITH CHECK (
  (SELECT "app_is_privileged"()) OR (SELECT "app_user_role"()) = 'AUTH' OR "user_id" = (SELECT "app_user_id"()));
CREATE POLICY "login_attempts_delete" ON "login_attempts" FOR DELETE USING ((SELECT "app_is_privileged"()));

-- Audit log: append-only (trigger forbid_change + no UPDATE / DELETE grant); a user writes entries as themselves ------
CREATE POLICY "audit_log_read" ON "audit_log" FOR SELECT USING (
  (SELECT "app_is_privileged"())
  OR "actor_id" = (SELECT "app_user_id"())
  OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));
CREATE POLICY "audit_log_insert" ON "audit_log" FOR INSERT WITH CHECK (
  (SELECT "app_is_privileged"())
  OR (SELECT "app_user_role"()) = 'AUTH'
  OR ((SELECT "app_is_signed_in"()) AND ("actor_id" IS NULL OR "actor_id" = (SELECT "app_user_id"()))));

-- Integration state (SharePoint delta links, the encrypted delegated token): admins and the system only -------------
CREATE POLICY "integration_state_privileged" ON "integration_state" FOR ALL
  USING ((SELECT "app_is_privileged"())) WITH CHECK ((SELECT "app_is_privileged"()));

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Views: the plain views run with the caller's rights and policies; the materialized KPI views (which cannot carry
--    policies) are reached only through filtering views with the same rule (a superuser / BYPASSRLS session sees all, as
--    row-level security would let it), and refreshed by the owner as SYSTEM.
-- ---------------------------------------------------------------------------------------------------------------------
ALTER VIEW "v_submittal_effective" SET (security_invoker = true);
ALTER VIEW "v_project_status_codes" SET (security_invoker = true);

CREATE VIEW "v_kpi_latest" WITH (security_barrier = true) AS
SELECT k.* FROM "mv_kpi_latest" k
WHERE (SELECT "app_is_privileged"()) OR (SELECT "app_is_trusted_role"())
   OR k."project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]);

CREATE VIEW "v_kpi_monthly" WITH (security_barrier = true) AS
SELECT k.* FROM "mv_kpi_monthly" k
WHERE (SELECT "app_is_privileged"()) OR (SELECT "app_is_trusted_role"())
   OR k."project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]);

-- The refresh must read every project, whoever triggers it: owner rights (REFRESH needs ownership) + SYSTEM context.
-- A `SET app.user_role` clause on the function would need superuser for a custom setting (Azure has none), so the body
-- switches the transaction-local value and puts the caller's back; on an error the transaction rolls back and the
-- setting with it.
CREATE OR REPLACE FUNCTION "refresh_kpi_views"() RETURNS void LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  caller_role text := coalesce(current_setting('app.user_role', true), '');
BEGIN
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  REFRESH MATERIALIZED VIEW CONCURRENTLY "mv_kpi_latest";
  REFRESH MATERIALIZED VIEW CONCURRENTLY "mv_kpi_monthly";
  PERFORM set_config('app.user_role', caller_role, true);
END
$fn$;
REVOKE ALL ON FUNCTION "refresh_kpi_views"() FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. Purge guard (ADR-0010 A1) tightened: app.purge is honoured only in an ADMIN or SYSTEM transaction.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "forbid_change_unless_purge"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND coalesce(current_setting('app.purge', true), '') = 'on'
     AND ("app_is_privileged"() OR "app_is_trusted_role"()) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 7. Grants to the runtime group role. A function so the go-live script can re-run it once the role exists.
--    Later migrations that add a table add it here (CREATE OR REPLACE) and call the function again.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION "app_grant_runtime_privileges"() RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_app') THEN
    RAISE NOTICE 'role innovo_app does not exist yet: grants skipped (docs/ops/db-roles.sql)';
    RETURN;
  END IF;
  REVOKE CREATE ON SCHEMA public FROM PUBLIC;
  GRANT USAGE ON SCHEMA public TO innovo_app;
  GRANT SELECT, INSERT, UPDATE, DELETE ON
    "users", "sessions", "template_versions", "reference_sets", "disciplines", "discipline_variants", "category_groups",
    "categories", "material_items", "status_codes", "mapping_profiles", "projects", "project_images", "project_members",
    "location_values", "source_files", "sync_runs", "sync_holds", "row_warnings", "review_rows", "skipped_rows",
    "submittal_rows", "corrections", "comments", "attachments", "issues", "integration_state", "lessons"
    TO innovo_app;
  GRANT SELECT, INSERT, DELETE ON "login_attempts" TO innovo_app;
  -- Frozen snapshots: insert, read, and the purge delete (UPDATE refused by grant and by trigger).
  GRANT SELECT, INSERT, DELETE ON "month_snapshots", "month_snapshot_rows" TO innovo_app;
  -- Append-only audit log.
  REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM innovo_app;
  GRANT SELECT, INSERT ON "audit_log" TO innovo_app;
  GRANT SELECT ON "v_submittal_effective", "v_project_status_codes", "v_kpi_latest", "v_kpi_monthly" TO innovo_app;
  REVOKE ALL ON "mv_kpi_latest", "mv_kpi_monthly" FROM innovo_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO innovo_app;
  GRANT EXECUTE ON FUNCTION "refresh_kpi_views"() TO innovo_app;
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM innovo_app;
  END IF;
END
$fn$;

SELECT "app_grant_runtime_privileges"();
