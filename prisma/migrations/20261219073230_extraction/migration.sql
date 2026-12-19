-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'CREDIT_NOTE', 'DEBIT_NOTE', 'OTHER');

-- DropIndex
DROP INDEX "Invoice_businessId_supplierGstin_invoiceNumber_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "aiRaw" JSONB,
ADD COLUMN     "approvedKey" TEXT,
ADD COLUMN     "documentType" "DocumentType",
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "issues" JSONB,
ADD COLUMN     "placeOfSupply" CHAR(2),
ADD COLUMN     "processedAt" TIMESTAMP(3),
ADD COLUMN     "roundOff" INTEGER,
ADD COLUMN     "uncertainFields" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_approvedKey_key" ON "Invoice"("approvedKey");

-- CreateIndex
CREATE INDEX "Invoice_businessId_supplierGstin_invoiceNumber_idx" ON "Invoice"("businessId", "supplierGstin", "invoiceNumber");

