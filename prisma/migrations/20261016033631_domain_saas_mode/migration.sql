-- CreateEnum
CREATE TYPE "DomainKind" AS ENUM ('ZONE', 'SAAS');

-- AlterEnum
ALTER TYPE "DomainStatus" ADD VALUE 'PENDING_DNS';

-- AlterTable
ALTER TABLE "Domain" ADD COLUMN     "cfHostnameId" TEXT,
ADD COLUMN     "dnsInstructions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "kind" "DomainKind" NOT NULL DEFAULT 'ZONE';
