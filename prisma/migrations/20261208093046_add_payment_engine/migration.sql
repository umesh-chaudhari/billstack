-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('RAZORPAY');

-- CreateEnum
CREATE TYPE "PaymentIntegrationMode" AS ENUM ('TEST', 'LIVE');

-- CreateEnum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('CREATING', 'CREATED', 'PAID', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentAllocationStatus" AS ENUM ('UNALLOCATED', 'APPLIED', 'REVIEW_REQUIRED');

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "paymentOrderId" TEXT NOT NULL,
    "providerPaymentId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "allocationStatus" "PaymentAllocationStatus" NOT NULL DEFAULT 'UNALLOCATED',
    "method" TEXT,
    "failureCode" TEXT,
    "capturedAt" TIMESTAMP(3),
    "providerCreatedAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantPaymentIntegration" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" "PaymentProvider" NOT NULL DEFAULT 'RAZORPAY',
    "mode" "PaymentIntegrationMode" NOT NULL DEFAULT 'TEST',
    "providerAccountId" TEXT,
    "credentialRef" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantPaymentIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "receipt" TEXT NOT NULL,
    "providerOrderId" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'CREATING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerPaymentId_key" ON "Payment"("providerPaymentId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_paymentOrderId_idx" ON "Payment"("tenantId", "paymentOrderId");

-- CreateIndex
CREATE INDEX "Payment_tenantId_status_createdAt_idx" ON "Payment"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_tenantId_id_key" ON "Payment"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TenantPaymentIntegration_tenantId_id_key" ON "TenantPaymentIntegration"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TenantPaymentIntegration_tenantId_provider_mode_key" ON "TenantPaymentIntegration"("tenantId", "provider", "mode");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_receipt_key" ON "PaymentOrder"("receipt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_providerOrderId_key" ON "PaymentOrder"("providerOrderId");

-- CreateIndex
CREATE INDEX "PaymentOrder_tenantId_status_createdAt_idx" ON "PaymentOrder"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_tenantId_id_key" ON "PaymentOrder"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_tenantId_invoiceId_key" ON "PaymentOrder"("tenantId", "invoiceId");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tenantId_paymentOrderId_fkey" FOREIGN KEY ("tenantId", "paymentOrderId") REFERENCES "PaymentOrder"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantPaymentIntegration" ADD CONSTRAINT "TenantPaymentIntegration_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_tenantId_invoiceId_fkey" FOREIGN KEY ("tenantId", "invoiceId") REFERENCES "Invoice"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_tenantId_integrationId_fkey" FOREIGN KEY ("tenantId", "integrationId") REFERENCES "TenantPaymentIntegration"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PaymentOrder"
    ADD CONSTRAINT "payment_order_positive_amount"
        CHECK (
            "amount" >= 100
                AND "currency" = 'INR'
            );

ALTER TABLE "Payment"
    ADD CONSTRAINT "payment_positive_amount"
        CHECK ("amount" > 0);

ALTER TABLE "PaymentOrder"
    ADD CONSTRAINT "payment_order_provider_id_required"
        CHECK (
            "status" NOT IN ('CREATED', 'PAID')
                OR "providerOrderId" IS NOT NULL
            );

CREATE UNIQUE INDEX "one_applied_payment_per_order"
    ON "Payment" ("tenantId", "paymentOrderId")
    WHERE "allocationStatus" = 'APPLIED';