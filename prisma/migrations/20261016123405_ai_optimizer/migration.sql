-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "playbook" TEXT;

-- CreateTable
CREATE TABLE "AiReview" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "versionId" TEXT,
    "rangeFrom" TEXT NOT NULL,
    "rangeTo" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DONE',
    "input" JSONB NOT NULL,
    "output" JSONB,
    "error" TEXT,
    "appliedIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiReview_pageId_createdAt_idx" ON "AiReview"("pageId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiReview" ADD CONSTRAINT "AiReview_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiReview" ADD CONSTRAINT "AiReview_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;
