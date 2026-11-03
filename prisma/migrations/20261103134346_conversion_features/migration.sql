-- CreateEnum
CREATE TYPE "BuyerSource" AS ENUM ('SHOPEE', 'TIKTOK', 'TOKOPEDIA', 'WHATSAPP', 'OFFLINE', 'LP', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LeadStatus" ADD VALUE 'PARTIAL';
ALTER TYPE "LeadStatus" ADD VALUE 'SUSPECT';

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "leadGuard" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "flagReason" TEXT,
ADD COLUMN     "ipHash" TEXT;

-- CreateTable
CREATE TABLE "Webhook" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "events" TEXT[] DEFAULT ARRAY['lead.created']::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Webhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookDelivery" (
    "id" BIGSERIAL NOT NULL,
    "webhookId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "leadId" TEXT,
    "status" INTEGER,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuyerProof" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT,
    "product" TEXT,
    "source" "BuyerSource" NOT NULL DEFAULT 'OTHER',
    "orderedAt" TIMESTAMP(3) NOT NULL,
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuyerProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeedTest" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "versionId" TEXT,
    "url" TEXT NOT NULL,
    "strategy" TEXT NOT NULL DEFAULT 'mobile',
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "score" INTEGER,
    "lcpMs" INTEGER,
    "fcpMs" INTEGER,
    "tbtMs" INTEGER,
    "cls" DOUBLE PRECISION,
    "siMs" INTEGER,
    "opportunities" JSONB,
    "error" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpeedTest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Webhook_brandId_idx" ON "Webhook"("brandId");

-- CreateIndex
CREATE INDEX "WebhookDelivery_webhookId_createdAt_idx" ON "WebhookDelivery"("webhookId", "createdAt");

-- CreateIndex
CREATE INDEX "BuyerProof_brandId_orderedAt_idx" ON "BuyerProof"("brandId", "orderedAt");

-- CreateIndex
CREATE INDEX "BuyerProof_brandId_batchId_idx" ON "BuyerProof"("brandId", "batchId");

-- CreateIndex
CREATE INDEX "SpeedTest_pageId_createdAt_idx" ON "SpeedTest"("pageId", "createdAt");

-- CreateIndex
CREATE INDEX "SpeedTest_brandId_createdAt_idx" ON "SpeedTest"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_brandId_phone_createdAt_idx" ON "Lead"("brandId", "phone", "createdAt");

-- CreateIndex
CREATE INDEX "Lead_brandId_ipHash_createdAt_idx" ON "Lead"("brandId", "ipHash", "createdAt");

-- AddForeignKey
ALTER TABLE "Webhook" ADD CONSTRAINT "Webhook_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookDelivery" ADD CONSTRAINT "WebhookDelivery_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES "Webhook"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyerProof" ADD CONSTRAINT "BuyerProof_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeedTest" ADD CONSTRAINT "SpeedTest_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeedTest" ADD CONSTRAINT "SpeedTest_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;
