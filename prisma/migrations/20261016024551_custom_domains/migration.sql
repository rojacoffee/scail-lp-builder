-- CreateEnum
CREATE TYPE "DomainStatus" AS ENUM ('AWAITING_REVIEW', 'PENDING_NS', 'ACTIVE', 'FAILED', 'REMOVED');

-- CreateTable
CREATE TABLE "Domain" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "zoneName" TEXT NOT NULL,
    "cfZoneId" TEXT,
    "status" "DomainStatus" NOT NULL DEFAULT 'AWAITING_REVIEW',
    "nameServers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "currentNs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "homePageId" TEXT,
    "lastError" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Domain_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Domain_hostname_key" ON "Domain"("hostname");

-- CreateIndex
CREATE INDEX "Domain_brandId_idx" ON "Domain"("brandId");

-- CreateIndex
CREATE INDEX "Domain_zoneName_idx" ON "Domain"("zoneName");

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Domain" ADD CONSTRAINT "Domain_homePageId_fkey" FOREIGN KEY ("homePageId") REFERENCES "Page"("id") ON DELETE SET NULL ON UPDATE CASCADE;
