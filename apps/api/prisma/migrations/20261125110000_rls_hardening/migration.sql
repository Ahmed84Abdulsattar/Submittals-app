-- ADR-0019 amendment A1 (security review R1-R6 of 25 Nov 2026): the settings app.user_id / app.user_role are trusted
-- only on the platform's own connections, admin rights come from the users table (not from a setting), SYSTEM only for
-- the worker and the migrator, the purge unlock is a SECURITY DEFINER function instead of a setting, AUTH is narrowed,
-- and every function pins its search_path.
--
-- Role groups (docs/ops/db-roles.sql): innovo_app (runtime: innovo_api, innovo_worker), innovo_worker, innovo_migrator.
-- Membership is checked for the CONNECTED login (session_user): inside a SECURITY DEFINER function current_user is the
-- owner, but the session is still the caller's.

-- ---------------------------------------------------------------------------------------------------------------------
-- 0. Principals: a private copy of (user id, role, active) that the policies can read without recursing into the
--    policies of "users" (which itself FORCEs row-level security). Filled now (as SYSTEM, under the helpers of the
--    previous migration) and kept in step by triggers. Only the owner can reach the schema.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS "app_private";
REVOKE ALL ON SCHEMA "app_private" FROM PUBLIC;

CREATE TABLE IF NOT EXISTS "app_private"."principals" (
  "user_id" uuid PRIMARY KEY,
  "role" "UserRole" NOT NULL,
  "active" boolean NOT NULL
);

SELECT set_config('app.user_role', 'SYSTEM', false);
INSERT INTO "app_private"."principals" ("user_id", "role", "active")
SELECT "id", "role", "status" = 'ACTIVE' FROM "users"
ON CONFLICT ("user_id") DO UPDATE SET "role" = EXCLUDED."role", "active" = EXCLUDED."active";
SELECT set_config('app.user_role', '', false);

CREATE FUNCTION "app_sync_principal"() RETURNS trigger LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM "app_private"."principals" WHERE "user_id" = OLD."id";
    RETURN OLD;
  END IF;
  INSERT INTO "app_private"."principals" ("user_id", "role", "active")
  VALUES (NEW."id", NEW."role", NEW."status" = 'ACTIVE')
  ON CONFLICT ("user_id") DO UPDATE SET "role" = EXCLUDED."role", "active" = EXCLUDED."active";
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "users_sync_principal" AFTER INSERT OR UPDATE OF "role", "status" OR DELETE ON "users"
  FOR EACH ROW EXECUTE FUNCTION "app_sync_principal"();

CREATE FUNCTION "app_clear_principals"() RETURNS trigger LANGUAGE plpgsql
  SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
BEGIN
  DELETE FROM "app_private"."principals";
  RETURN NULL;
END
$fn$;
CREATE TRIGGER "users_clear_principals" AFTER TRUNCATE ON "users"
  FOR EACH STATEMENT EXECUTE FUNCTION "app_clear_principals"();

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Context helpers (R1, R3, d)
-- ---------------------------------------------------------------------------------------------------------------------
-- Is the connected login (or, with p_current, the current role) a member of the group? False when the group does not
-- exist (a development database without the platform roles).
CREATE FUNCTION "app_role_in"(p_group text, p_current boolean DEFAULT false) RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles r
    WHERE r.rolname = p_group
      AND pg_catalog.pg_has_role(CASE WHEN p_current THEN current_user ELSE session_user END, r.oid, 'MEMBER'))
$fn$;

-- R1: the user id counts only on the platform's connections; any other login (a person, a tool) gets NULL.
CREATE OR REPLACE FUNCTION "app_user_id"() RETURNS uuid
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT CASE WHEN "app_role_in"('innovo_app') OR "app_role_in"('innovo_migrator')
              THEN nullif(current_setting('app.user_id', true), '')::uuid END
$fn$;

-- R3: only the system markers are read from the setting, each only where it may come from: SYSTEM from the worker, the
-- migrator, or inside a function owned by the migrator (SECURITY DEFINER); AUTH from a runtime login. A user's role is
-- never taken from the setting (d): see app_principal_role().
CREATE OR REPLACE FUNCTION "app_user_role"() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT CASE coalesce(current_setting('app.user_role', true), '')
    WHEN 'SYSTEM' THEN CASE WHEN "app_role_in"('innovo_worker') OR "app_role_in"('innovo_migrator')
                                 OR "app_role_in"('innovo_migrator', true) THEN 'SYSTEM' ELSE '' END
    WHEN 'AUTH' THEN CASE WHEN "app_role_in"('innovo_app') THEN 'AUTH' ELSE '' END
    ELSE '' END
$fn$;

-- (d) The signed-in user's role as stored in users (via the principals copy); NULL when unknown or disabled.
CREATE FUNCTION "app_principal_role"() RETURNS text
  LANGUAGE sql STABLE PARALLEL SAFE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
  SELECT p."role"::text FROM "app_private"."principals" p WHERE p."user_id" = "app_user_id"() AND p."active"
$fn$;

CREATE OR REPLACE FUNCTION "app_is_privileged"() RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT "app_user_role"() = 'SYSTEM' OR coalesce("app_principal_role"() = 'ADMIN', false)
$fn$;

CREATE OR REPLACE FUNCTION "app_is_signed_in"() RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT "app_principal_role"() IS NOT NULL
$fn$;

CREATE OR REPLACE FUNCTION "app_member_project_ids"() RETURNS uuid[]
  LANGUAGE sql STABLE PARALLEL SAFE SET search_path = public, pg_temp AS $fn$
  SELECT coalesce(array_agg(m."project_id"), '{}'::uuid[])
  FROM "project_members" m
  JOIN "projects" p ON p."id" = m."project_id" AND p."status" = 'ACTIVE'
  WHERE m."user_id" = "app_user_id"() AND "app_is_signed_in"()
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. AUTH narrowed (R2): no session access at all (the guard's lookup is the function below; a new session is written
--    after the password check, as the user); on users only the lock-out columns and the last login.
-- ---------------------------------------------------------------------------------------------------------------------
DROP POLICY "sessions_own" ON "sessions";
CREATE POLICY "sessions_own" ON "sessions" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR "user_id" = (SELECT "app_user_id"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "user_id" = (SELECT "app_user_id"()));

DROP POLICY "audit_log_insert" ON "audit_log";
CREATE POLICY "audit_log_insert" ON "audit_log" FOR INSERT WITH CHECK (
  (SELECT "app_is_privileged"())
  OR ((SELECT "app_is_signed_in"()) AND ("actor_id" IS NULL OR "actor_id" = (SELECT "app_user_id"()))));

CREATE OR REPLACE FUNCTION "users_guard_privileged_columns"() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF "app_is_privileged"() OR "app_is_trusted_role"() THEN
    RETURN NEW;
  END IF;
  IF "app_user_role"() = 'AUTH' AND "app_user_id"() IS NULL THEN
    IF (to_jsonb(NEW) - ARRAY['failed_login_count', 'locked_until', 'last_login_at', 'updated_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['failed_login_count', 'locked_until', 'last_login_at', 'updated_at']) THEN
      RAISE EXCEPTION 'users: sign-in may only change the lock-out columns' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW."role", NEW."status", NEW."email") IS DISTINCT FROM (OLD."role", OLD."status", OLD."email") THEN
    RAISE EXCEPTION 'users: role, status and email change only as ADMIN or SYSTEM' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$fn$;

-- The guard's session lookup (before the user is known): one session by its token hash, with its user. Reads as SYSTEM
-- inside (owner rights; FORCE applies to the owner too) and puts the caller's setting back.
CREATE FUNCTION "app_session_by_token_hash"(p_token_hash text)
  RETURNS TABLE ("session_id" uuid, "created_at" timestamptz, "expires_at" timestamptz, "last_seen_at" timestamptz, "user_id" uuid, "email" text,
                 "name" text, "role" text, "status" text, "must_change_password" boolean)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  caller_role text := coalesce(current_setting('app.user_role', true), '');
BEGIN
  PERFORM set_config('app.user_role', 'SYSTEM', true);
  RETURN QUERY
    SELECT s."id", s."created_at"::timestamptz, s."expires_at"::timestamptz, s."last_seen_at"::timestamptz, u."id", u."email", u."name",
           u."role"::text, u."status"::text, u."must_change_password"
    FROM "sessions" s JOIN "users" u ON u."id" = s."user_id"
    WHERE s."token_hash" = p_token_hash AND s."revoked_at" IS NULL
    LIMIT 1;
  PERFORM set_config('app.user_role', caller_role, true);
END
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. A member's upload updates its own project (header from the file, last sync) and the project's own Lists; the
--    administrative columns stay admin / system work (trigger).
-- ---------------------------------------------------------------------------------------------------------------------
DROP POLICY "projects_update" ON "projects";
CREATE POLICY "projects_update" ON "projects" FOR UPDATE
  USING ((SELECT "app_is_privileged"()) OR "id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))
  WITH CHECK ((SELECT "app_is_privileged"()) OR "id" = ANY ((SELECT "app_member_project_ids"())::uuid[]));

CREATE FUNCTION "projects_guard_privileged_columns"() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  IF (NEW."code", NEW."status", NEW."rejection_target", NEW."approved_at", NEW."approved_by", NEW."created_by")
     IS DISTINCT FROM (OLD."code", OLD."status", OLD."rejection_target", OLD."approved_at", OLD."approved_by", OLD."created_by")
     AND NOT ("app_is_privileged"() OR "app_is_trusted_role"()) THEN
    RAISE EXCEPTION 'projects: code, status, rejection target and approval change only as ADMIN or SYSTEM'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "projects_guard_privileged_columns" BEFORE UPDATE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION "projects_guard_privileged_columns"();

DO $lists$
DECLARE
  t text;
  member_set text := '(SELECT "app_is_privileged"()) OR "project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[])';
  member_child text := '(SELECT "app_is_privileged"()) OR EXISTS (SELECT 1 FROM "reference_sets" s WHERE s."id" = %I."reference_set_id" '
                       'AND s."project_id" = ANY ((SELECT "app_member_project_ids"())::uuid[]))';
BEGIN
  EXECUTE 'DROP POLICY "reference_sets_insert" ON "reference_sets"';
  EXECUTE 'DROP POLICY "reference_sets_update" ON "reference_sets"';
  EXECUTE 'DROP POLICY "reference_sets_delete" ON "reference_sets"';
  EXECUTE format('CREATE POLICY "reference_sets_insert" ON "reference_sets" FOR INSERT WITH CHECK (%s)', member_set);
  EXECUTE format('CREATE POLICY "reference_sets_update" ON "reference_sets" FOR UPDATE USING (%s) WITH CHECK (%s)', member_set, member_set);
  EXECUTE format('CREATE POLICY "reference_sets_delete" ON "reference_sets" FOR DELETE USING (%s)', member_set);
  FOREACH t IN ARRAY ARRAY['disciplines', 'discipline_variants', 'category_groups', 'categories', 'material_items', 'status_codes'] LOOP
    EXECUTE format('DROP POLICY %I ON %I', t || '_insert', t);
    EXECUTE format('DROP POLICY %I ON %I', t || '_update', t);
    EXECUTE format('DROP POLICY %I ON %I', t || '_delete', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (' || member_child || ')', t || '_insert', t, t);
    EXECUTE format('CREATE POLICY %I ON %I FOR UPDATE USING (' || member_child || ') WITH CHECK (' || member_child || ')',
                   t || '_update', t, t, t);
    EXECUTE format('CREATE POLICY %I ON %I FOR DELETE USING (' || member_child || ')', t || '_delete', t, t);
  END LOOP;
END
$lists$;

-- The importer's code-defined UNIFIED profiles get their table row the first time any file uses them (importing
-- upserts it during a member's upload); legacy (per-project) profiles stay admin / system work.
DROP POLICY "mapping_profiles_insert" ON "mapping_profiles";
DROP POLICY "mapping_profiles_update" ON "mapping_profiles";
CREATE POLICY "mapping_profiles_insert" ON "mapping_profiles" FOR INSERT WITH CHECK (
  (SELECT "app_is_privileged"()) OR ((SELECT "app_is_signed_in"()) AND "kind" = 'UNIFIED' AND "project_code" IS NULL));
CREATE POLICY "mapping_profiles_update" ON "mapping_profiles" FOR UPDATE
  USING ((SELECT "app_is_privileged"()) OR ((SELECT "app_is_signed_in"()) AND "kind" = 'UNIFIED' AND "project_code" IS NULL))
  WITH CHECK ((SELECT "app_is_privileged"()) OR ((SELECT "app_is_signed_in"()) AND "kind" = 'UNIFIED' AND "project_code" IS NULL));

-- Template versions (code + name, e.g. unified-v1) are likewise registered on first use by the file that names them.
DROP POLICY "template_versions_insert" ON "template_versions";
DROP POLICY "template_versions_update" ON "template_versions";
CREATE POLICY "template_versions_insert" ON "template_versions" FOR INSERT WITH CHECK (
  (SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));
CREATE POLICY "template_versions_update" ON "template_versions" FOR UPDATE
  USING ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()))
  WITH CHECK ((SELECT "app_is_privileged"()) OR (SELECT "app_is_signed_in"()));

-- Analysed uploads waiting for their commit (importing: key 'legacy-upload.<id>', JSON value with "uploadedBy") belong to
-- their uploader; every other key (SharePoint delta links, the encrypted delegated token) stays admin / system only.
-- CASE keeps the JSON cast away from the other keys, whose values are not JSON.
DROP POLICY "integration_state_privileged" ON "integration_state";
CREATE POLICY "integration_state_privileged" ON "integration_state" FOR ALL
  USING ((SELECT "app_is_privileged"()) OR CASE WHEN "key" LIKE 'legacy-upload.%'
    THEN ("value"::jsonb ->> 'uploadedBy') = (SELECT "app_user_id"())::text ELSE false END)
  WITH CHECK ((SELECT "app_is_privileged"()) OR CASE WHEN "key" LIKE 'legacy-upload.%'
    THEN ("value"::jsonb ->> 'uploadedBy') = (SELECT "app_user_id"())::text ELSE false END);

-- ---------------------------------------------------------------------------------------------------------------------
-- 4. Purge (c): no setting unlocks anything any more. The append-only tables refuse every DELETE except one made by
--    their owner, i.e. inside these SECURITY DEFINER functions, which check that the caller is an admin (or the system).
--    The runtime role loses DELETE on them altogether.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "forbid_change_unless_purge"() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
BEGIN
  -- Only the owner, i.e. inside the purge functions; no exemption for superuser sessions either (they can still
  -- disable the trigger deliberately, which is visible).
  IF TG_OP = 'DELETE' AND
     current_user = (SELECT pg_catalog.pg_get_userbyid(c.relowner) FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% is append-only (% not allowed)', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$fn$;

CREATE FUNCTION "app_assert_purge_allowed"() RETURNS void
  LANGUAGE plpgsql STABLE SET search_path = public, pg_temp AS $fn$
BEGIN
  IF NOT "app_is_privileged"() THEN
    RAISE EXCEPTION 'purge needs an administrator' USING ERRCODE = 'insufficient_privilege';
  END IF;
END
$fn$;

-- D32 file purge: the corrections of the file's rows. Returns how many went.
CREATE FUNCTION "app_purge_file_corrections"(p_file_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "corrections" c USING "submittal_rows" r WHERE c."submittal_id" = r."id" AND r."source_file_id" = p_file_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;

-- D34 project delete: the project's corrections.
CREATE FUNCTION "app_purge_project_corrections"(p_project_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "corrections" WHERE "project_id" = p_project_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;

-- D34 project delete: every month-end snapshot version of the project, rows first.
CREATE FUNCTION "app_purge_project_snapshots"(p_project_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM "app_assert_purge_allowed"();
  DELETE FROM "month_snapshot_rows" sr USING "month_snapshots" s WHERE sr."snapshot_id" = s."id" AND s."project_id" = p_project_id;
  DELETE FROM "month_snapshots" WHERE "project_id" = p_project_id;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 5. Grants (replaces the function of migration 20261125100000)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION "app_grant_runtime_privileges"() RETURNS void
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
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
    "submittal_rows", "comments", "attachments", "issues", "integration_state", "lessons"
    TO innovo_app;
  GRANT SELECT, INSERT, DELETE ON "login_attempts" TO innovo_app;
  -- Append-only: corrections are updated (status changes) but never deleted; snapshots are only inserted and read.
  -- Purges go through the app_purge_* functions (c).
  REVOKE DELETE, TRUNCATE ON "corrections", "month_snapshots", "month_snapshot_rows" FROM innovo_app;
  GRANT SELECT, INSERT, UPDATE ON "corrections" TO innovo_app;
  GRANT SELECT, INSERT ON "month_snapshots", "month_snapshot_rows" TO innovo_app;
  REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM innovo_app;
  GRANT SELECT, INSERT ON "audit_log" TO innovo_app;
  GRANT SELECT ON "v_submittal_effective", "v_project_status_codes", "v_kpi_latest", "v_kpi_monthly" TO innovo_app;
  REVOKE ALL ON "mv_kpi_latest", "mv_kpi_monthly" FROM innovo_app;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO innovo_app;
  REVOKE ALL ON FUNCTION "refresh_kpi_views"(), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION "refresh_kpi_views"(), "app_session_by_token_hash"(text), "app_purge_file_corrections"(uuid),
    "app_purge_project_corrections"(uuid), "app_purge_project_snapshots"(uuid) TO innovo_app;
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON "_prisma_migrations" FROM innovo_app;
  END IF;
END
$fn$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 6. R4: every function of the schema runs with a pinned search_path (a temp table or a function the caller planted
--    cannot be picked up instead of ours). Extension functions are left alone.
-- ---------------------------------------------------------------------------------------------------------------------
DO $pin$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
      AND NOT coalesce(p.proconfig::text[] @> ARRAY['search_path=public, pg_temp'], false)
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn);
  END LOOP;
END
$pin$;

SELECT "app_grant_runtime_privileges"();
