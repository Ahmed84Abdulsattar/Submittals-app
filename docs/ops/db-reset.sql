-- Clean start after UAT (scripts/ops/clean-start.sh, ADR-0018 / ADR-0019): drops EVERY object of the application in
-- `public` and in the job-queue schema, so that `submittals migrate` (prisma migrate deploy -> pg-boss migrate -> seed)
-- rebuilds them exactly as on a fresh deploy (FORCE row-level security, policies and the runtime grants come back with
-- the migrations; the pg-boss tables get their grants from the default privileges set by db-roles.sql).
--
--   PGOPTIONS='-c app.user_role=SYSTEM -c lock_timeout=10s' \
--   psql "$MIGRATOR_URL" -v ON_ERROR_STOP=1 -X -q -v jobs_schema=pgboss -f docs/ops/db-reset.sql
--
-- Runs as innovo_migrator (the owner). It never drops or alters a role, a schema grant or a default privilege, nor the
-- schemas public and the jobs schema (only app_private, which a migration creates),
-- and leaves the extensions in place (pg_trgm belongs to the server admin; the migrations only CREATE ... IF NOT EXISTS).
-- One transaction: on any error nothing is dropped. ALL DATA IS LOST: take a backup first.

\if :{?jobs_schema}
\else
  \set jobs_schema pgboss
\endif

BEGIN;

-- The schema name reaches the DO block as a setting (psql variables are not expanded inside $$ bodies); it is only ever
-- used through format('%I'), so it cannot inject SQL.
SELECT set_config('reset.jobs_schema', :'jobs_schema', true);

DO $reset$
DECLARE
  target text;
  item record;
BEGIN
  IF current_setting('reset.jobs_schema') = 'public' THEN
    RAISE EXCEPTION 'jobs_schema must not be public';
  END IF;
  FOREACH target IN ARRAY ARRAY['public', current_setting('reset.jobs_schema')] LOOP
    -- Relations not created by an extension: materialized views, views, tables (partitions go with their parent),
    -- sequences. CASCADE removes the policies, triggers, indexes and dependent views with them.
    FOR item IN
      SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = target AND c.relkind IN ('m', 'v', 'r', 'p', 'S') AND NOT c.relispartition
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
      ORDER BY CASE c.relkind WHEN 'm' THEN 1 WHEN 'v' THEN 2 WHEN 'p' THEN 3 WHEN 'r' THEN 4 ELSE 5 END
    LOOP
      CONTINUE WHEN to_regclass(format('%I.%I', target, item.relname)) IS NULL; -- already gone through a CASCADE
      EXECUTE format('DROP %s IF EXISTS %I.%I CASCADE',
        CASE item.relkind WHEN 'm' THEN 'MATERIALIZED VIEW' WHEN 'v' THEN 'VIEW' WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END,
        target, item.relname);
    END LOOP;
    -- Functions and procedures not created by an extension.
    FOR item IN
      SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = target
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    LOOP
      EXECUTE format('DROP ROUTINE IF EXISTS %s CASCADE', item.signature);
    END LOOP;
    -- Enums, domains, ranges and standalone composite types not created by an extension.
    FOR item IN
      SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = target AND t.typtype IN ('e', 'd', 'r', 'c')
        AND (t.typtype <> 'c' OR (SELECT c.relkind FROM pg_class c WHERE c.oid = t.typrelid) = 'c')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e')
    LOOP
      EXECUTE format('DROP TYPE IF EXISTS %I.%I CASCADE', target, item.typname);
    END LOOP;
  END LOOP;
END
$reset$;

-- The private schema of the row-level security helpers is created by a migration (20261125110000), so it goes too.
DROP SCHEMA IF EXISTS app_private CASCADE;

-- Report: what is left (only extension objects; the schemas themselves stay).
SELECT n.nspname AS schema, count(c.oid) AS relations_left
FROM pg_namespace n LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relkind IN ('r', 'p', 'v', 'm', 'S')
WHERE n.nspname IN ('public', current_setting('reset.jobs_schema'))
GROUP BY n.nspname ORDER BY 1;

COMMIT;
