-- Expand step: a legacy re-upload remembers the legacy file it replaces (ADR-0011).
-- AlterTable
ALTER TABLE "source_files" ADD COLUMN "replaces_file_id" UUID;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_replaces_file_id_fkey" FOREIGN KEY ("replaces_file_id") REFERENCES "source_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
