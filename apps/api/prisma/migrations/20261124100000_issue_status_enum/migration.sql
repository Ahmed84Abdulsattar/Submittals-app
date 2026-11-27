-- D57: issues.status becomes a fixed set OPEN | CLOSED | REOPENED (enum "IssueStatus", default OPEN). Existing free-text
-- values are mapped case-insensitively (trimmed, inner spaces ignored): closed / done / resolved / complete / completed /
-- cancelled -> CLOSED; reopened / re-opened -> REOPENED; anything else (incl. "In progress" and blank) -> OPEN.
-- The (type, status) list index is dropped and rebuilt on the converted column.

CREATE TYPE "IssueStatus" AS ENUM ('OPEN', 'CLOSED', 'REOPENED');

DROP INDEX "issues_type_status_idx";

ALTER TABLE "issues"
  ALTER COLUMN "status" TYPE "IssueStatus" USING (
    CASE
      WHEN lower(regexp_replace("status", '\s+', '', 'g'))
           IN ('closed', 'done', 'resolved', 'complete', 'completed', 'cancelled') THEN 'CLOSED'
      WHEN lower(regexp_replace("status", '\s+', '', 'g')) IN ('reopened', 're-opened') THEN 'REOPENED'
      ELSE 'OPEN'
    END
  )::"IssueStatus",
  ALTER COLUMN "status" SET DEFAULT 'OPEN';

CREATE INDEX "issues_type_status_idx" ON "issues"("type", "status");
