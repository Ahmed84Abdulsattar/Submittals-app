-- Database roles of the Submittals Platform (ADR-0019, D59 b). Run by the SERVER ADMIN against the application
-- database, at go-live and after a password rotation (idempotent: it creates what is missing and resets the passwords):
--
--   psql -v ON_ERROR_STOP=1 -q \
--     -v migrator_password=... -v api_password=... -v worker_password=... [-v jobs_schema=pgboss] \
--     -f docs/ops/db-roles.sql -d "$ADMIN_DATABASE_URL"
--
-- Options first, the connection last (-d): psql on Windows stops reading options at the first plain argument, so with
-- the URL first it would ignore -v / -f and open an interactive prompt.
--
-- (`submittals db-roles` in the api image runs exactly this; Azure: the `<prefix>-db-roles` job.)
--
--   innovo_migrator  LOGIN   owns the schema; the migrate job only (prisma migrate deploy, pg-boss migrate, seed)
--                            (verified with a non-superuser CREATEROLE admin, as on Azure: test of 25 Nov 2026)
--   innovo_app       NOLOGIN runtime privileges: data only (granted by the migrations, app_grant_runtime_privileges())
--   innovo_api       LOGIN   member of innovo_app: DATABASE_URL of the api containers
--   innovo_worker    LOGIN   member of innovo_app: DATABASE_URL of the worker container
--
-- Works without superuser (Azure Database for PostgreSQL Flexible Server: the admin has CREATEROLE, not SUPERUSER).
-- No role gets SUPERUSER, CREATEDB, CREATEROLE, REPLICATION or BYPASSRLS. Passwords travel only as psql variables.

\if :{?jobs_schema}
\else
  \set jobs_schema pgboss
\endif

-- 1. Roles (create if missing) ------------------------------------------------------------------------------------------
SELECT 'CREATE ROLE innovo_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_migrator') \gexec
SELECT 'CREATE ROLE innovo_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_app') \gexec
SELECT 'CREATE ROLE innovo_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_api') \gexec
SELECT 'CREATE ROLE innovo_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'innovo_worker') \gexec

-- 2. Passwords (SCRAM, set on every run: rotation = run again with new values) -------------------------------------------
SET password_encryption = 'scram-sha-256';
ALTER ROLE innovo_migrator PASSWORD :'migrator_password';
ALTER ROLE innovo_api PASSWORD :'api_password';
ALTER ROLE innovo_worker PASSWORD :'worker_password';

-- 3. Membership: the runtime logins inherit innovo_app; the admin may act as the migrator to hand the database over -----
GRANT innovo_app TO innovo_api;
GRANT innovo_app TO innovo_worker;
GRANT innovo_migrator TO CURRENT_USER;

-- Connection limits keep a runaway pool from starving the migrate job and the admin. Per replica: Prisma pool 10 +
-- pg-boss 10; api up to 2 replicas by default (D66, 3 as an upper bound) and worker 1, doubled while an old and a new revision overlap in a rollout.
ALTER ROLE innovo_api CONNECTION LIMIT 120;
ALTER ROLE innovo_worker CONNECTION LIMIT 40;
ALTER ROLE innovo_migrator CONNECTION LIMIT 5;

-- No role-level default for app.user_role: only a superuser may ALTER ROLE ... SET a custom setting. Sessions of the
-- migrator see no rows under the FORCEd row-level security until they say SYSTEM themselves:
--   SET app.user_role = 'SYSTEM';   (or PGOPTIONS='-c app.user_role=SYSTEM'; the seed CLIs do it by connection option)

-- 4. Database: owned by the migrator, reachable only by the platform's roles ---------------------------------------------
SELECT format('ALTER DATABASE %I OWNER TO innovo_migrator', current_database()) \gexec
GRANT USAGE, CREATE ON SCHEMA public TO innovo_migrator;
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()) \gexec
-- TEMPORARY only for the migrator (a migration uses temp tables); the runtime cannot create temp objects that could
-- shadow a name in a search_path (R4; the policy helpers pin search_path as well).
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO innovo_migrator', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO innovo_app', current_database()) \gexec
SELECT format('REVOKE TEMPORARY ON DATABASE %I FROM innovo_app', current_database()) \gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- pg_trgm (allow-listed in the server parameter azure.extensions on Azure); harmless when it exists.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 5. Job queue schema (pg-boss): created and migrated by the migrator (`pg-boss migrate` in the migrate job), used by the
--    runtime with DML only. Queues must stay non-partitioned (the default): a partitioned queue would need DDL.
SELECT format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION innovo_migrator', :'jobs_schema') \gexec
SELECT format('GRANT USAGE ON SCHEMA %I TO innovo_app', :'jobs_schema') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO innovo_app', :'jobs_schema') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO innovo_app', :'jobs_schema') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA %I GRANT EXECUTE ON FUNCTIONS TO innovo_app', :'jobs_schema') \gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO innovo_app', :'jobs_schema') \gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO innovo_app', :'jobs_schema') \gexec
SELECT format('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA %I TO innovo_app', :'jobs_schema') \gexec

-- 6. Application grants: on the first run the tables do not exist yet (the migrate job grants them at the end of migration
--    20261125100000); on later runs (rotation, repair) re-apply them as the owner.
SET ROLE innovo_migrator;
SELECT 'SELECT app_grant_runtime_privileges()'
WHERE to_regprocedure('public.app_grant_runtime_privileges()') IS NOT NULL \gexec
RESET ROLE;

-- 7. Report ---------------------------------------------------------------------------------------------------------------
SELECT r.rolname AS role, r.rolcanlogin AS login, r.rolsuper AS superuser, r.rolbypassrls AS bypassrls,
       r.rolconnlimit AS conn_limit,
       coalesce((SELECT string_agg(g.rolname, ', ') FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid
                 WHERE m.member = r.oid), '') AS member_of
FROM pg_roles r
WHERE r.rolname IN ('innovo_migrator', 'innovo_app', 'innovo_api', 'innovo_worker')
ORDER BY 1;
