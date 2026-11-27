-- D48, ADR-0017 A: 9 canonical disciplines per template set, variant codes as data, one fallback (OT).
-- Expand + reference-data migration. Excel inputs and frozen snapshots are not touched; submittal_rows.discipline is
-- re-derived by the backend's reclassify job through packages/domain (ADR-0017 A7), never by SQL here.

-- Normalised code: trimmed, inner spaces collapsed, upper-case (same comparison as the domain's listKey).
CREATE FUNCTION "discipline_code_key"(code TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE STRICT AS $fn$
  SELECT upper(regexp_replace(btrim(code), '\s+', ' ', 'g'))
$fn$;

-- AlterTable
ALTER TABLE "disciplines" ADD COLUMN "is_fallback" BOOLEAN NOT NULL DEFAULT false;
-- At most one fallback per reference set (Prisma cannot express a partial unique index).
CREATE UNIQUE INDEX "disciplines_one_fallback_key" ON "disciplines"("reference_set_id") WHERE "is_fallback";

-- CreateTable
CREATE TABLE "discipline_variants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reference_set_id" UUID NOT NULL,
    "discipline_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "code_key" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "discipline_variants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "discipline_variants_reference_set_id_code_key_key" ON "discipline_variants"("reference_set_id", "code_key");
CREATE INDEX "discipline_variants_discipline_id_idx" ON "discipline_variants"("discipline_id");

-- AddForeignKey
ALTER TABLE "discipline_variants" ADD CONSTRAINT "discipline_variants_reference_set_id_fkey" FOREIGN KEY ("reference_set_id") REFERENCES "reference_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "discipline_variants" ADD CONSTRAINT "discipline_variants_discipline_id_fkey" FOREIGN KEY ("discipline_id") REFERENCES "disciplines"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "discipline_variants" ADD CONSTRAINT "discipline_variants_code_not_blank" CHECK (btrim("code") <> '');

-- One code resolves to one discipline: a variant keeps its code_key, belongs to a discipline of its own set and never
-- equals a discipline code of that set; a discipline code never equals a variant of its set.
CREATE FUNCTION "discipline_variants_check"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  NEW."code_key" := discipline_code_key(NEW."code");
  IF NOT EXISTS (SELECT 1 FROM "disciplines" d WHERE d."id" = NEW."discipline_id" AND d."reference_set_id" = NEW."reference_set_id") THEN
    RAISE EXCEPTION 'discipline variant % belongs to a discipline of another reference set', NEW."code"
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM "disciplines" d
             WHERE d."reference_set_id" = NEW."reference_set_id" AND discipline_code_key(d."code") = NEW."code_key") THEN
    RAISE EXCEPTION 'discipline variant % equals a discipline code', NEW."code" USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "discipline_variants_check" BEFORE INSERT OR UPDATE ON "discipline_variants"
  FOR EACH ROW EXECUTE FUNCTION "discipline_variants_check"();

CREATE FUNCTION "disciplines_code_not_variant"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF EXISTS (SELECT 1 FROM "discipline_variants" v
             WHERE v."reference_set_id" = NEW."reference_set_id" AND v."code_key" = discipline_code_key(NEW."code")) THEN
    RAISE EXCEPTION 'discipline code % is already a variant', NEW."code" USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER "disciplines_code_not_variant" BEFORE INSERT OR UPDATE OF "code", "reference_set_id" ON "disciplines"
  FOR EACH ROW EXECUTE FUNCTION "disciplines_code_not_variant"();

-- ---------------------------------------------------------------------------------------------------------------------
-- Reference data of existing template sets (a fresh database has none: the seed writes the same from disciplines.csv).
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TEMP TABLE "d48_canon" ("code" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "seq" INT NOT NULL, "is_fallback" BOOLEAN NOT NULL);
INSERT INTO "d48_canon" VALUES
  ('GEN', 'General / Project-wide', 0, false), ('STU', 'Structural', 1, false), ('CIVIL', 'Civil & Infrastructure', 2, false),
  ('ARC', 'Architectural', 3, false), ('INT', 'Interior Design', 4, false), ('VET', 'Vertical Transportation', 5, false),
  ('LAN', 'Landscape', 6, false), ('BMU', 'Façade', 7, false), ('OT', 'Others', 8, true);
CREATE TEMP TABLE "d48_variants" ("code" TEXT PRIMARY KEY, "canonical" TEXT NOT NULL REFERENCES "d48_canon"("code"));
INSERT INTO "d48_variants" VALUES
  ('STR', 'STU'), ('ST', 'STU'), ('CIV', 'CIVIL'), ('AR', 'ARC'), ('ID', 'INT'),
  ('VT', 'VET'), ('VTR', 'VET'), ('LA', 'LAN'), ('LS', 'LAN'), ('FAC', 'BMU');

-- 1. Rename the old template codes in place (ids, and so every category link, are kept): STR -> STU, CIV -> CIVIL ...
--    One old row per canonical code and set (if a set had both STR and ST, the first by seq is renamed).
WITH renames AS (
  SELECT DISTINCT ON (d."reference_set_id", v."canonical") d."id", v."canonical"
  FROM "disciplines" d
  JOIN "reference_sets" rs ON rs."id" = d."reference_set_id" AND rs."scope_key" = 'TEMPLATE'
  JOIN "d48_variants" v ON v."code" = discipline_code_key(d."code")
  WHERE NOT EXISTS (SELECT 1 FROM "disciplines" x WHERE x."reference_set_id" = d."reference_set_id" AND x."code" = v."canonical")
  ORDER BY d."reference_set_id", v."canonical", d."seq", d."id"
)
UPDATE "disciplines" d
SET "code" = r."canonical", "updated_at" = CURRENT_TIMESTAMP
FROM renames r
WHERE d."id" = r."id";

-- 2. The 9 with their names, order and fallback flag (adds OT).
INSERT INTO "disciplines" ("reference_set_id", "code", "name", "seq", "is_fallback")
SELECT rs."id", c."code", c."name", c."seq", c."is_fallback"
FROM "reference_sets" rs CROSS JOIN "d48_canon" c
WHERE rs."scope_key" = 'TEMPLATE'
ON CONFLICT ("reference_set_id", "code") DO UPDATE
SET "name" = EXCLUDED."name", "seq" = EXCLUDED."seq", "is_fallback" = EXCLUDED."is_fallback", "updated_at" = CURRENT_TIMESTAMP;

-- 3. Every category (template and project sets) points to the canonical discipline of its template version's set:
--    matched by code or variant, anything else to the fallback. Categories without a default discipline stay NULL.
WITH resolved AS (
  SELECT c."id" AS "category_id",
         coalesce(direct."id", via."id", fb."id") AS "discipline_id"
  FROM "categories" c
  JOIN "disciplines" old ON old."id" = c."default_discipline_id"
  JOIN "reference_sets" own ON own."id" = c."reference_set_id"
  JOIN "reference_sets" t ON t."template_version_id" = own."template_version_id" AND t."scope_key" = 'TEMPLATE'
  LEFT JOIN "d48_canon" canon ON canon."code" = discipline_code_key(old."code")
  LEFT JOIN "disciplines" direct ON direct."reference_set_id" = t."id" AND direct."code" = canon."code"
  LEFT JOIN "d48_variants" v ON v."code" = discipline_code_key(old."code")
  LEFT JOIN "disciplines" via ON via."reference_set_id" = t."id" AND via."code" = v."canonical"
  LEFT JOIN "disciplines" fb ON fb."reference_set_id" = t."id" AND fb."is_fallback"
)
UPDATE "categories" c
SET "default_discipline_id" = r."discipline_id", "updated_at" = CURRENT_TIMESTAMP
FROM resolved r
WHERE c."id" = r."category_id" AND r."discipline_id" IS NOT NULL AND c."default_discipline_id" <> r."discipline_id";

-- 4. An old code that could not be renamed (its canonical row already existed) is now unused in the template set.
DELETE FROM "disciplines" d
USING "reference_sets" rs, "d48_variants" v
WHERE rs."id" = d."reference_set_id" AND rs."scope_key" = 'TEMPLATE' AND discipline_code_key(d."code") = v."code";

-- 5. The variants of each template set.
INSERT INTO "discipline_variants" ("reference_set_id", "discipline_id", "code")
SELECT d."reference_set_id", d."id", v."code"
FROM "d48_variants" v
JOIN "disciplines" d ON d."code" = v."canonical"
JOIN "reference_sets" rs ON rs."id" = d."reference_set_id" AND rs."scope_key" = 'TEMPLATE'
ON CONFLICT ("reference_set_id", "code_key") DO NOTHING;

DROP TABLE "d48_variants";
DROP TABLE "d48_canon";
