-- AlterTable
ALTER TABLE "Page" ADD COLUMN     "trashedAt" TIMESTAMP(3),
ADD COLUMN     "trashedFromSlug" TEXT;

-- Existing archived pages go to the trash, keeping their original slug for restore.
UPDATE "Page" SET "trashedAt" = "updatedAt", "trashedFromSlug" = regexp_replace("slug", '-arsip-[a-z0-9]+$', '') WHERE "status" = 'ARCHIVED';
