-- CreateTable
CREATE TABLE "ZoneOwner" (
    "zoneName" TEXT NOT NULL,
    "cfZoneId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZoneOwner_pkey" PRIMARY KEY ("zoneName")
);

-- CreateIndex
CREATE UNIQUE INDEX "ZoneOwner_cfZoneId_key" ON "ZoneOwner"("cfZoneId");

-- AddForeignKey
ALTER TABLE "ZoneOwner" ADD CONSTRAINT "ZoneOwner_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
