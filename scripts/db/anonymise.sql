-- Anonymises a RESTORED COPY of production so it can be used for development or support (docs/data/database.md).
-- NEVER run this on the production database. Run it on the copy:
--   psql -X -v ON_ERROR_STOP=1 -f scripts/db/anonymise.sql -d "$COPY_DATABASE_URL"   (options first: Windows psql)
-- Needs a superuser (session_replication_role) because the audit tables are append-only (trigger).
--
-- What is scrubbed: people (users, sessions, login attempts, audit log), free text typed in the app (comments,
-- attachment names, correction reasons, issue text) and the Excel Remarks column. What is kept on purpose: project,
-- subcontractor and submittal data, because they are the business data the copy is needed for.

BEGIN;
SET LOCAL session_replication_role = replica;

-- People: every account gets a throw-away address and the same unusable hash, so nobody can log in.
UPDATE users SET
  email = 'user-' || substr(id::text, 1, 8) || '@example.invalid',
  name = 'User ' || substr(id::text, 1, 8),
  password_hash = '$argon2id$v=19$m=19456,t=2,p=1$ANONYMISED$ANONYMISED',
  failed_login_count = 0,
  locked_until = NULL;
DELETE FROM sessions;
DELETE FROM login_attempts;
TRUNCATE audit_log;

-- Text typed in the app.
UPDATE comments SET body = 'Anonymised comment';
UPDATE attachments SET file_name = 'attachment-' || substr(id::text, 1, 8), storage_key = 'anonymised/' || id::text, sha256 = NULL;
UPDATE corrections SET reason = 'Anonymised reason', resolution_reason = NULL;
UPDATE issues SET
  suggestion = NULL, letter_reference = NULL, ei_no = NULL, affected_activities = NULL, originator = NULL, action_by = NULL;

-- Excel free text and contact-like fields.
UPDATE submittal_rows SET remarks = NULL, folder_link = NULL;
UPDATE source_files SET path = 'anonymised/' || id::text, sharepoint_item_id = NULL;

COMMIT;

SELECT refresh_kpi_views();
