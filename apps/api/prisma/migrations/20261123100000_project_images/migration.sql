-- D43: one optional photo per project. Expand only: a new 1:1 table, nothing existing changes.
-- Two re-encoded WebP renditions (banner, thumbnail) behind the StoragePort; the row is deleted with its project (cascade).
-- The stored bytes are not the database's: the project-admin purge reads banner_key / thumbnail_key before deleting the
-- project and removes them through the StoragePort after commit (same path as attachments).
-- CreateTable
CREATE TABLE "project_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "project_id" UUID NOT NULL,
    "banner_key" TEXT NOT NULL,
    "thumbnail_key" TEXT NOT NULL,
    "content_type" TEXT NOT NULL DEFAULT 'image/webp',
    "banner_width" INTEGER NOT NULL,
    "banner_height" INTEGER NOT NULL,
    "banner_bytes" INTEGER NOT NULL,
    "thumbnail_width" INTEGER NOT NULL,
    "thumbnail_height" INTEGER NOT NULL,
    "thumbnail_bytes" INTEGER NOT NULL,
    "focal_x" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
    "focal_y" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "version" INTEGER NOT NULL DEFAULT 1,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,

    CONSTRAINT "project_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_images_project_id_key" ON "project_images"("project_id");

-- CreateIndex
CREATE INDEX "project_images_uploaded_by_idx" ON "project_images"("uploaded_by");

-- AddForeignKey
ALTER TABLE "project_images" ADD CONSTRAINT "project_images_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_images" ADD CONSTRAINT "project_images_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Data integrity (not business rules): sizes are positive, the 5 MB upload limit (D43) also bounds a rendition, the focal
-- point is a fraction of the image, the two renditions never share a storage key.
ALTER TABLE "project_images"
  ADD CONSTRAINT "project_images_content_type_webp" CHECK ("content_type" = 'image/webp'),
  ADD CONSTRAINT "project_images_banner_size" CHECK (
    "banner_width" > 0 AND "banner_height" > 0 AND "banner_bytes" > 0 AND "banner_bytes" <= 5242880),
  ADD CONSTRAINT "project_images_thumbnail_size" CHECK (
    "thumbnail_width" > 0 AND "thumbnail_height" > 0 AND "thumbnail_bytes" > 0 AND "thumbnail_bytes" <= 5242880),
  ADD CONSTRAINT "project_images_focal_point" CHECK ("focal_x" BETWEEN 0 AND 1 AND "focal_y" BETWEEN 0 AND 1),
  ADD CONSTRAINT "project_images_distinct_keys" CHECK ("banner_key" <> "thumbnail_key"),
  ADD CONSTRAINT "project_images_version_positive" CHECK ("version" >= 1);

-- ETag / cache-buster: the version goes up by exactly 1 whenever a storage key changes (photo replaced) and never moves
-- otherwise (focal-point edits keep it), whatever the UPDATE sets. Inserts keep the default 1.
CREATE FUNCTION "project_images_bump_version"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."banner_key" IS DISTINCT FROM OLD."banner_key" OR NEW."thumbnail_key" IS DISTINCT FROM OLD."thumbnail_key" THEN
    NEW."version" := OLD."version" + 1;
  ELSE
    NEW."version" := OLD."version";
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "project_images_version" BEFORE UPDATE ON "project_images"
  FOR EACH ROW EXECUTE FUNCTION "project_images_bump_version"();
