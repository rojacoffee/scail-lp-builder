-- CreateEnum
CREATE TYPE "WaMatch" AS ENUM ('CODE', 'TIME', 'NONE');

-- CreateEnum
CREATE TYPE "WaOrderStatus" AS ENUM ('PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CapiStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "orderWa" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "WaClick" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "blockId" TEXT,
    "code" TEXT NOT NULL,
    "eventId" TEXT,
    "visitorId" TEXT,
    "fbp" TEXT,
    "fbc" TEXT,
    "ipEnc" TEXT,
    "uaEnc" TEXT,
    "utm" JSONB NOT NULL DEFAULT '{}',
    "device" TEXT,
    "url" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaClick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaOrder" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "clickId" TEXT,
    "matchMethod" "WaMatch" NOT NULL,
    "buyerPhone" TEXT NOT NULL,
    "buyerName" TEXT,
    "buyerCity" TEXT,
    "value" INTEGER NOT NULL,
    "items" TEXT,
    "status" "WaOrderStatus" NOT NULL DEFAULT 'PAID',
    "paidAt" TIMESTAMP(3) NOT NULL,
    "capiStatus" "CapiStatus" NOT NULL DEFAULT 'PENDING',
    "capiError" TEXT,
    "capiSentAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaClick_brandId_createdAt_idx" ON "WaClick"("brandId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WaClick_brandId_code_key" ON "WaClick"("brandId", "code");

-- CreateIndex
CREATE INDEX "WaOrder_brandId_paidAt_idx" ON "WaOrder"("brandId", "paidAt");

-- CreateIndex
CREATE INDEX "WaOrder_clickId_idx" ON "WaOrder"("clickId");

-- AddForeignKey
ALTER TABLE "WaClick" ADD CONSTRAINT "WaClick_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaClick" ADD CONSTRAINT "WaClick_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaOrder" ADD CONSTRAINT "WaOrder_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaOrder" ADD CONSTRAINT "WaOrder_clickId_fkey" FOREIGN KEY ("clickId") REFERENCES "WaClick"("id") ON DELETE SET NULL ON UPDATE CASCADE;
