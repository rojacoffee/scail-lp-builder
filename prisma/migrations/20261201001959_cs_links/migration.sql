-- AlterTable
ALTER TABLE "WaOrder" ADD COLUMN     "csLinkId" TEXT,
ADD COLUMN     "csName" TEXT;

-- CreateTable
CREATE TABLE "CsLink" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CsLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CsLink_tokenHash_key" ON "CsLink"("tokenHash");

-- CreateIndex
CREATE INDEX "CsLink_brandId_idx" ON "CsLink"("brandId");

-- AddForeignKey
ALTER TABLE "WaOrder" ADD CONSTRAINT "WaOrder_csLinkId_fkey" FOREIGN KEY ("csLinkId") REFERENCES "CsLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CsLink" ADD CONSTRAINT "CsLink_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
