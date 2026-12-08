-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('OPEN', 'OVERDUE', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('INITIAL', 'RENEWAL');

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "invoiceSequence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "type" "InvoiceType" NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "billingCycle" INTEGER NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerEmail" TEXT NOT NULL,
    "customerAddress" TEXT,
    "subtotal" INTEGER NOT NULL,
    "taxAmount" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL,
    "amountPaid" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitAmount" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Invoice_tenantId_status_issuedAt_idx" ON "Invoice"("tenantId", "status", "issuedAt");

-- CreateIndex
CREATE INDEX "Invoice_status_dueAt_idx" ON "Invoice"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_id_key" ON "Invoice"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_invoiceNumber_key" ON "Invoice"("tenantId", "invoiceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_subscriptionId_billingCycle_key" ON "Invoice"("tenantId", "subscriptionId", "billingCycle");

-- CreateIndex
CREATE INDEX "InvoiceItem_tenantId_invoiceId_idx" ON "InvoiceItem"("tenantId", "invoiceId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_tenantId_subscriptionId_fkey" FOREIGN KEY ("tenantId", "subscriptionId") REFERENCES "Subscription"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceItem" ADD CONSTRAINT "InvoiceItem_tenantId_invoiceId_fkey" FOREIGN KEY ("tenantId", "invoiceId") REFERENCES "Invoice"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Tenant"
    ADD CONSTRAINT "tenant_invoice_sequence_non_negative"
        CHECK ("invoiceSequence" >= 0);

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_valid_amounts"
        CHECK (
            "subtotal" > 0
                AND "taxAmount" >= 0
                AND "total"::bigint =
    "subtotal"::bigint + "taxAmount"::bigint
    AND "amountPaid" IN (0, "total")
    );

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_supported_currency"
        CHECK ("currency" = 'INR');

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_valid_billing_cycle"
        CHECK (
            ("type" = 'INITIAL' AND "billingCycle" = 0)
                OR
            ("type" = 'RENEWAL' AND "billingCycle" > 0)
            );

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_valid_due_date"
        CHECK ("dueAt" >= "issuedAt");

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_valid_period"
        CHECK (
            (
                "periodStart" IS NULL
                    AND "periodEnd" IS NULL
                )
                OR
            (
                "periodStart" IS NOT NULL
                    AND "periodEnd" IS NOT NULL
                    AND "periodEnd" > "periodStart"
                )
            );

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_payment_consistency"
        CHECK (
            (
                "status" = 'PAID'
                    AND "amountPaid" = "total"
                    AND "paidAt" IS NOT NULL
                )
                OR
            (
                "status" <> 'PAID'
                    AND "amountPaid" = 0
                    AND "paidAt" IS NULL
                )
            );

ALTER TABLE "Invoice"
    ADD CONSTRAINT "invoice_void_consistency"
        CHECK (
            ("status" = 'VOID' AND "voidedAt" IS NOT NULL)
                OR
            ("status" <> 'VOID' AND "voidedAt" IS NULL)
            );

ALTER TABLE "InvoiceItem"
    ADD CONSTRAINT "invoice_item_valid_amount"
        CHECK (
            "quantity" > 0
                AND "unitAmount" > 0
                AND "amount"::bigint =
    "quantity"::bigint * "unitAmount"::bigint
    );