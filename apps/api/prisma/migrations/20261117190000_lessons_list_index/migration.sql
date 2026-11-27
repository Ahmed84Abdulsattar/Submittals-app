-- The default list is ordered by (date desc, id): the index carries the id tie-breaker. Contract limits as CHECKs.
-- DropIndex
DROP INDEX "lessons_project_id_date_idx";

-- CreateIndex
CREATE INDEX "lessons_project_id_date_id_idx" ON "lessons"("project_id", "date" DESC, "id");

ALTER TABLE "lessons" ADD CONSTRAINT "lessons_description_length" CHECK (char_length("description") <= 4000);
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_recommendation_length" CHECK (char_length("recommendation") <= 4000);
