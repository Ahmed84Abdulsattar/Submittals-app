-- Each file version read from SharePoint is its own source_files row (history: SUPERSEDED, held PENDING, REJECTED).
-- The item may therefore repeat; only one version of an item may be ACTIVE. Replaces source_files_sharepoint_item_key.
DROP INDEX "source_files_sharepoint_item_key";
CREATE UNIQUE INDEX "source_files_sharepoint_item_active_key" ON "source_files" ("sharepoint_item_id")
  WHERE "sharepoint_item_id" IS NOT NULL AND "status" = 'ACTIVE';
