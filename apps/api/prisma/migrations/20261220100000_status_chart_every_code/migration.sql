-- The status chart shows every code of the Lists sheet, D, E and TR included (docs/05 section 5, product owner 15 Dec 2026).
UPDATE "status_codes" SET "in_distribution" = true, "updated_at" = now()
WHERE "code" IN ('D', 'E', 'TR') AND NOT "in_distribution";
