-- R-OPS2 (decided 26 Nov 2026): attachments up to 50 MB, the same as an uploaded log (UPLOAD_MAX_MB); drawing PDFs are
-- often larger than 10 MB. MAX_ATTACHMENT_BYTES = 50 MB (packages/contracts). Widening only: every stored row still fits.
ALTER TABLE "attachments" DROP CONSTRAINT "attachments_size_range";
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_range" CHECK ("size_bytes" BETWEEN 0 AND 52428800);
