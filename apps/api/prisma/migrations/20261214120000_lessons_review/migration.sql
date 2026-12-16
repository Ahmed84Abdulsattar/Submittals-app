-- ADR-0022 (owner decision 14 Dec 2026): management review of lessons learned. A lesson is a DRAFT of its author until
-- submitted (IN_REVIEW); an admin approves it (APPROVED: visible to everyone, locked) or returns it with a note
-- (CHANGES_REQUESTED). An approved lesson changes only through a proposed change (change_* columns) that is reviewed the
-- same way. Expand only: the table keeps its RLS policy (lessons_signed_in, 20261125*); visibility per status is applied
-- by the application.

-- CreateEnum
CREATE TYPE "LessonStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED');

-- CreateEnum
CREATE TYPE "LessonChangeStatus" AS ENUM ('IN_REVIEW', 'CHANGES_REQUESTED');

-- Existing lessons were written by admins (the only writers before this change): they are APPROVED, reviewed by their
-- author at their last change. The column default is DRAFT for every lesson written from now on.
ALTER TABLE "lessons"
  ADD COLUMN "status" "LessonStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "review_note" TEXT,
  ADD COLUMN "submitted_at" TIMESTAMPTZ(3),
  ADD COLUMN "reviewed_by" UUID,
  ADD COLUMN "reviewed_at" TIMESTAMPTZ(3),
  ADD COLUMN "change_title" TEXT,
  ADD COLUMN "change_date" DATE,
  ADD COLUMN "change_description" TEXT,
  ADD COLUMN "change_recommendation" TEXT,
  ADD COLUMN "change_status" "LessonChangeStatus",
  ADD COLUMN "change_by" UUID,
  ADD COLUMN "change_at" TIMESTAMPTZ(3),
  ADD COLUMN "change_note" TEXT;

-- FORCE ROW LEVEL SECURITY also binds the migration's role: without an actor it would see (and update) no row.
SELECT set_config('app.user_role', 'SYSTEM', false);
UPDATE "lessons" SET "reviewed_by" = "author_id", "reviewed_at" = "updated_at", "submitted_at" = "created_at";
SELECT set_config('app.user_role', '', false);

ALTER TABLE "lessons" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_change_by_fkey" FOREIGN KEY ("change_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "lessons_status_idx" ON "lessons"("status");

-- CreateIndex
CREATE INDEX "lessons_change_status_idx" ON "lessons"("change_status");

-- Constraints the app also enforces.
-- A returned lesson carries the note that says what to change.
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_review_note_when_returned"
  CHECK ("status" <> 'CHANGES_REQUESTED' OR "review_note" IS NOT NULL);
-- A proposed change is whole (every change_* column but the note set together) and only on an approved lesson.
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_change_complete" CHECK (
  ("change_status" IS NULL AND "change_title" IS NULL AND "change_date" IS NULL AND "change_description" IS NULL
    AND "change_recommendation" IS NULL AND "change_by" IS NULL AND "change_at" IS NULL AND "change_note" IS NULL)
  OR ("change_status" IS NOT NULL AND "change_title" IS NOT NULL AND "change_date" IS NOT NULL
    AND "change_description" IS NOT NULL AND "change_recommendation" IS NOT NULL AND "change_by" IS NOT NULL
    AND "change_at" IS NOT NULL AND "status" = 'APPROVED'));
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_change_title_length"
  CHECK ("change_title" IS NULL OR char_length("change_title") BETWEEN 1 AND 200);
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_change_text_length"
  CHECK ("change_description" IS NULL OR (char_length("change_description") <= 4000 AND char_length("change_recommendation") <= 4000));
-- A returned change carries its note.
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_change_note_when_returned"
  CHECK ("change_status" IS DISTINCT FROM 'CHANGES_REQUESTED' OR "change_note" IS NOT NULL);
