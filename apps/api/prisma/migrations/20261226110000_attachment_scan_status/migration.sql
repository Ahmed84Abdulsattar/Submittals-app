-- Owner decision of 21 Dec 2026: an optional malware scan of attachments (MALWARE_SCAN_DRIVER, off by default). Every
-- attachment records what the scanner said. NOT_SCANNED: stored without a scanner (all attachments before this change);
-- CLEAN: the scanner found nothing; INFECTED: the scanner found malware in a stored file (a new upload that is infected
-- is refused and never stored). Expand only: existing rows become NOT_SCANNED.
CREATE TYPE "AttachmentScanStatus" AS ENUM ('NOT_SCANNED', 'CLEAN', 'INFECTED');

ALTER TABLE "attachments" ADD COLUMN "scan_status" "AttachmentScanStatus" NOT NULL DEFAULT 'NOT_SCANNED';
