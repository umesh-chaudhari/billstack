-- CreateEnum
CREATE TYPE "PaymentReminderType" AS ENUM ('INVOICE_ISSUED', 'PAYMENT_DUE_SOON', 'FINAL_REMINDER');

-- AlterTable
ALTER TABLE "PaymentOrder" ADD COLUMN     "lastReconciledAt" TIMESTAMP(3),
ADD COLUMN     "reconcileAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "reconcileAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "reconcileError" TEXT;

-- CreateTable
CREATE TABLE "PaymentReminder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "type" "PaymentReminderType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentReminder_tenantId_createdAt_idx" ON "PaymentReminder"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReminder_tenantId_invoiceId_type_key" ON "PaymentReminder"("tenantId", "invoiceId", "type");

-- CreateIndex
CREATE INDEX "PaymentOrder_status_reconcileAfter_idx" ON "PaymentOrder"("status", "reconcileAfter");

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_tenantId_invoiceId_fkey" FOREIGN KEY ("tenantId", "invoiceId") REFERENCES "Invoice"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
