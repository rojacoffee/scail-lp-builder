-- AlterTable
ALTER TABLE "Domain" ADD COLUMN     "verifyToken" TEXT;

-- CreateTable
CREATE TABLE "NotifyRecipient" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotifyRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotifyRecipient_tokenHash_key" ON "NotifyRecipient"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "NotifyRecipient_brandId_email_key" ON "NotifyRecipient"("brandId", "email");

-- AddForeignKey
ALTER TABLE "NotifyRecipient" ADD CONSTRAINT "NotifyRecipient_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
