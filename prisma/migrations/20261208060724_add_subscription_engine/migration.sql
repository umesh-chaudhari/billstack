-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'PAST_DUE', 'CANCELLED', 'EXPIRED');

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "planPriceVersion" INTEGER NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "billingAnchorDay" INTEGER,
    "startedAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "nextBillingAt" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "cancelRequestedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancellationReason" TEXT,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Subscription_tenantId_customerId_status_idx" ON "Subscription"("tenantId", "customerId", "status");

-- CreateIndex
CREATE INDEX "Subscription_tenantId_planId_status_idx" ON "Subscription"("tenantId", "planId", "status");

-- CreateIndex
CREATE INDEX "Subscription_tenantId_status_createdAt_idx" ON "Subscription"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Subscription_status_nextBillingAt_idx" ON "Subscription"("status", "nextBillingAt");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_tenantId_id_key" ON "Subscription"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_tenantId_customerId_fkey" FOREIGN KEY ("tenantId", "customerId") REFERENCES "Customer"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_tenantId_planId_planPriceVersion_fkey" FOREIGN KEY ("tenantId", "planId", "planPriceVersion") REFERENCES "PlanPrice"("tenantId", "planId", "version") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "subscription_unique_live_plan"
    ON "Subscription" (
                       "tenantId",
                       "customerId",
                       "planId"
        )
    WHERE "status" IN (
    'PENDING',
    'ACTIVE',
    'PAST_DUE'
);

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_positive_amount"
        CHECK ("amount" > 0);

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_supported_currency"
        CHECK ("currency" = 'INR');

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_valid_anchor"
        CHECK (
            "billingAnchorDay" IS NULL
                OR "billingAnchorDay" BETWEEN 1 AND 31
            );

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_valid_period"
        CHECK (
            (
                "currentPeriodStart" IS NULL
                    AND "currentPeriodEnd" IS NULL
                )
                OR
            (
                "currentPeriodStart" IS NOT NULL
                    AND "currentPeriodEnd" IS NOT NULL
                    AND "currentPeriodEnd" > "currentPeriodStart"
                )
            );