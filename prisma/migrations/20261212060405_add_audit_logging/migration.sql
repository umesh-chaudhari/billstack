-- CreateEnum
CREATE TYPE "AuditActorType" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AuditEntityType" AS ENUM ('TENANT', 'USER', 'CUSTOMER', 'PLAN', 'SUBSCRIPTION', 'INVOICE', 'PAYMENT', 'PAYMENT_ORDER', 'PAYMENT_INTEGRATION');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('CUSTOMER_CREATED', 'CUSTOMER_UPDATED', 'CUSTOMER_DELETED', 'PLAN_CREATED', 'PLAN_UPDATED', 'PLAN_PRICE_CHANGED', 'PLAN_ACTIVATED', 'PLAN_DEACTIVATED', 'SUBSCRIPTION_CREATED', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_RENEWED', 'SUBSCRIPTION_CANCELLED', 'SUBSCRIPTION_CANCELLATION_SCHEDULED', 'SUBSCRIPTION_CANCELLATION_REVOKED', 'SUBSCRIPTION_EXPIRED', 'SUBSCRIPTION_PAST_DUE', 'INVOICE_CREATED', 'INVOICE_PAID', 'INVOICE_VOIDED', 'PAYMENT_ALLOCATED', 'PAYMENT_REVIEW_REQUIRED', 'PAYMENT_ORDER_RECOVERED');

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorType" "AuditActorType" NOT NULL,
    "actorUserId" TEXT,
    "actorRole" "MemberRole",
    "source" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "entityType" "AuditEntityType" NOT NULL,
    "entityId" TEXT NOT NULL,
    "requestId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_createdAt_id_idx" ON "AuditLog"("tenantId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_entityType_entityId_createdAt_idx" ON "AuditLog"("tenantId", "entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_actorUserId_createdAt_idx" ON "AuditLog"("tenantId", "actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_action_createdAt_idx" ON "AuditLog"("tenantId", "action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_requestId_idx" ON "AuditLog"("requestId");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
    ADD CONSTRAINT "audit_valid_actor"
        CHECK (
            (
                "actorType" = 'USER'
                    AND "actorUserId" IS NOT NULL
                    AND "actorRole" IS NOT NULL
                )
                OR
            (
                "actorType" = 'SYSTEM'
                    AND "actorUserId" IS NULL
                    AND "actorRole" IS NULL
                )
            );

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Audit logs are append-only';
RETURN NULL;
END;
$$;

CREATE TRIGGER audit_log_prevent_mutation
    BEFORE UPDATE OR DELETE OR TRUNCATE
    ON "AuditLog"
    FOR EACH STATEMENT
EXECUTE FUNCTION prevent_audit_log_mutation();
