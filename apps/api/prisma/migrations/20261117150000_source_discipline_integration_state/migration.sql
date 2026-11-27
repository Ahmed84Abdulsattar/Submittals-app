-- Expand step: one nullable column and one new table (backward compatible).
-- AlterTable
ALTER TABLE "submittal_rows" ADD COLUMN "source_discipline" TEXT;

-- CreateTable
CREATE TABLE "integration_state" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_state_pkey" PRIMARY KEY ("key")
);
