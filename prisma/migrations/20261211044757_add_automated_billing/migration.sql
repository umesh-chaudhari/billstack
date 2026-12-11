-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "billingCycle" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "graceEndsAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Subscription_status_graceEndsAt_idx" ON "Subscription"("status", "graceEndsAt");

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_non_negative_billing_cycle"
        CHECK ("billingCycle" >= 0);

ALTER TABLE "Subscription"
    ADD CONSTRAINT "subscription_valid_grace_period"
        CHECK (
            "graceEndsAt" IS NULL
                OR (
                "currentPeriodEnd" IS NOT NULL
                    AND "graceEndsAt" > "currentPeriodEnd"
                )
            );