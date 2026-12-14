import { prisma } from "../../config/prisma.js";

import { env } from "../../config/env.js";

import { AppError } from "../../utils/AppError.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";


import {
    writeAuditLog,
} from "../audit/audit.service.js";

import {
    createRenewalInvoice,
    voidOutstandingInvoices,
} from "../invoices/invoice.service.js";

import {
    assertTransition,
} from "../subscriptions/subscription.lifecycle.js";

type BillingAction =
    | "RENEWAL_GENERATED"
    | "SCHEDULED_CANCELLATION"
    | "SUBSCRIPTION_EXPIRED"
    | "INITIAL_PAYMENT_EXPIRED"
    | "MISSED_RENEWAL_WINDOW"
    | "SKIPPED";

const terminateSubscription = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    subscriptionId: string,
    currentStatus:
        | "PENDING"
        | "ACTIVE"
        | "PAST_DUE",
    targetStatus:
        | "CANCELLED"
        | "EXPIRED",
    endedAt: Date,
    reason: string
) => {
    assertTransition(
        currentStatus,
        targetStatus
    );

    await voidOutstandingInvoices(
        tx,
        tenantId,
        subscriptionId,
        "BILLING_WORKER"
    );

    const terminatedSubscription =
        await tx.subscription.update({
            where: {
                tenantId_id: {
                    tenantId,

                    id: subscriptionId,
                },
            },

            data: {
                status: targetStatus,

                endedAt,

                cancelledAt:
                    targetStatus === "CANCELLED"
                        ? endedAt
                        : null,

                cancellationReason: reason,

                cancelAtPeriodEnd: false,

                nextBillingAt: null,

                graceEndsAt: null,
            },
        });

    await writeAuditLog(tx, {
        tenantId,

        systemSource: "BILLING_WORKER",

        action:
            targetStatus === "EXPIRED"
                ? "SUBSCRIPTION_EXPIRED"
                : "SUBSCRIPTION_CANCELLED",

        entityType: "SUBSCRIPTION",

        entityId: subscriptionId,

        before: {
            status: currentStatus,
        },

        after: {
            status: targetStatus,

            endedAt: endedAt.toISOString(),
        },

        metadata: {
            reason,
        },
    });

    return terminatedSubscription;
};

const handleActiveSubscription = async (
    tx: Prisma.TransactionClient,
    subscription: {
        id: string;
        tenantId: string;
        currentPeriodEnd: Date | null;
        nextBillingAt: Date | null;
        cancelAtPeriodEnd: boolean;
        cancellationReason: string | null;
    },
    now: Date
): Promise<BillingAction> => {
    if (
        !subscription.currentPeriodEnd ||
        !subscription.nextBillingAt
    ) {
        throw new AppError(
            "Active subscription has invalid billing dates",
            500
        );
    }

    if (
        subscription.currentPeriodEnd > now ||
        subscription.nextBillingAt > now
    ) {
        return "SKIPPED";
    }

    const {
        id,
        tenantId,
    } = subscription;

    if (subscription.cancelAtPeriodEnd) {
        await terminateSubscription(
            tx,
            tenantId,
            id,
            "ACTIVE",
            "CANCELLED",
            subscription.currentPeriodEnd,
            subscription.cancellationReason ??
            "Scheduled cancellation"
        );

        return "SCHEDULED_CANCELLATION";
    }

    const graceEndsAt = new Date(
        subscription.currentPeriodEnd.getTime() +
        env.BILLING_GRACE_PERIOD_DAYS *
        24 * 60 * 60 * 1000
    );

    // Coordinate with the existing state machine.
    assertTransition(
        "ACTIVE",
        "PAST_DUE"
    );

    if (graceEndsAt <= now) {
        // Worker was unavailable for the
        // entire renewal window.

        await tx.subscription.update({
            where: {
                tenantId_id: {
                    tenantId,
                    id,
                },
            },

            data: {
                status: "PAST_DUE",
                graceEndsAt,
                nextBillingAt: null,
            },
        });
        await writeAuditLog(tx, {
            tenantId,

            systemSource: "BILLING_WORKER",

            action: "SUBSCRIPTION_PAST_DUE",

            entityType: "SUBSCRIPTION",

            entityId: id,

            before: {
                status: "ACTIVE",
            },

            after: {
                status: "PAST_DUE",

                graceEndsAt:
                    graceEndsAt,
            }
        });

        await terminateSubscription(
            tx,
            tenantId,
            id,
            "PAST_DUE",
            "EXPIRED",
            graceEndsAt,
            "Renewal window elapsed"
        );

        return "MISSED_RENEWAL_WINDOW";
    }

    const invoice = await createRenewalInvoice(
        tx,
        tenantId,
        id,
        env.BILLING_GRACE_PERIOD_DAYS
    );

    await tx.subscription.update({
        where: {
            tenantId_id: {
                tenantId,
                id,
            },
        },

        data: {
            status: "PAST_DUE",

            graceEndsAt: invoice.dueAt,

            // Prevent repeated active billing scans.
            nextBillingAt: null,
        },
    });

    await writeAuditLog(tx, {
        tenantId,

        systemSource: "BILLING_WORKER",

        action: "INVOICE_CREATED",

        entityType: "INVOICE",

        entityId: invoice.id,

        after: {
            type: "RENEWAL",

            status: invoice.status,

            billingCycle: invoice.billingCycle,

            total: invoice.total,

            dueAt: invoice.dueAt.toISOString(),
        },

        metadata: {
            subscriptionId: id,
        },
    });

    await writeAuditLog(tx, {
        tenantId,

        systemSource: "BILLING_WORKER",

        action: "SUBSCRIPTION_PAST_DUE",

        entityType: "SUBSCRIPTION",

        entityId: id,

        before: {
            status: "ACTIVE",
        },

        after: {
            status: "PAST_DUE",

            graceEndsAt:
                invoice.dueAt.toISOString(),
        },

        metadata: {
            invoiceId: invoice.id,

            billingCycle: invoice.billingCycle,
        },
    });


    return "RENEWAL_GENERATED";
};
const handlePastDueSubscription = async (
    tx: Prisma.TransactionClient,
    subscription: {
        id: string;
        tenantId: string;
        graceEndsAt: Date | null;
    },
    now: Date
): Promise<BillingAction> => {
    if (!subscription.graceEndsAt) {
        throw new AppError(
            "Past-due subscription has no grace deadline",
            500
        );
    }

    if (subscription.graceEndsAt > now) {
        return "SKIPPED";
    }

    await terminateSubscription(
        tx,
        subscription.tenantId,
        subscription.id,
        "PAST_DUE",
        "EXPIRED",
        subscription.graceEndsAt,
        "Renewal payment not received"
    );

    return "SUBSCRIPTION_EXPIRED";
};

const handlePendingSubscription = async (
    tx: Prisma.TransactionClient,
    subscription: {
        id: string;
        tenantId: string;
    },
    now: Date
): Promise<BillingAction> => {
    const invoice =
        await tx.invoice.findUnique({
            where: {
                tenantId_subscriptionId_billingCycle: {
                    tenantId: subscription.tenantId,

                    subscriptionId: subscription.id,

                    billingCycle: 0,
                },
            },
        });

    if (!invoice) {
        throw new AppError(
            "Initial invoice is missing",
            500
        );
    }

    if (
        !["OPEN", "OVERDUE"].includes(
            invoice.status
        ) ||
        invoice.dueAt > now
    ) {
        return "SKIPPED";
    }

    await terminateSubscription(
        tx,

        subscription.tenantId,

        subscription.id,

        "PENDING",

        "CANCELLED",

        invoice.dueAt,

        "Initial payment deadline exceeded"
    );

    return "INITIAL_PAYMENT_EXPIRED";
};

export const processNextBillingAction =
    async (): Promise<BillingAction | null> => {

        return prisma.$transaction(
            async (tx) => {
                const now = new Date();

                const rows = await tx.$queryRaw<
                    {
                        id: string;
                        tenantId: string;
                    }[]
                >`
                    SELECT
                        s."id",
                        s."tenantId"

                    FROM "Subscription" s

                    WHERE
                    (
                        s."status" = 'ACTIVE'

                        AND s."nextBillingAt" <= ${now}
                        AND s."currentPeriodEnd" <= ${now}
                    )

                    OR
                    (
                        s."status" = 'PAST_DUE'

                        AND s."graceEndsAt" <= ${now}
                    )

                    OR
                    (
                        s."status" = 'PENDING'

                        AND EXISTS (
                            SELECT 1
                            FROM "Invoice" i

                            WHERE
                                i."tenantId" = s."tenantId"

                                AND i."subscriptionId" = s."id"

                                AND i."billingCycle" = 0

                                AND i."status" IN (
                                    'OPEN',
                                    'OVERDUE'
                                )

                                AND i."dueAt" <= ${now}
                        )
                    )

                    ORDER BY s."createdAt" ASC, s."id" ASC

                    LIMIT 1

                    FOR UPDATE OF s SKIP LOCKED
                `;

                const row = rows[0];

                if (!row) {
                    return null;
                }

                const subscription =
                    await tx.subscription.findUniqueOrThrow({
                        where: {
                            tenantId_id: {
                                tenantId: row.tenantId,
                                id: row.id,
                            },
                        },
                    });

                switch (subscription.status) {
                    case "ACTIVE":

                        return await handleActiveSubscription(
                            tx,
                            subscription,
                            now
                        );

                    case "PAST_DUE":

                        return await handlePastDueSubscription(
                            tx,
                            subscription,
                            now
                        );

                    case "PENDING":

                        return await handlePendingSubscription(
                            tx,
                            subscription,
                            now
                        );

                    default:

                        return "SKIPPED";
                }
            },

            {
                isolationLevel: "ReadCommitted",

                maxWait: 5000,

                timeout: 15000,
            }
        );
    };
export const processBillingBatch = async () => {
    const summary = {
        handled: 0,

        renewalsGenerated: 0,

        scheduledCancellations: 0,

        expiredSubscriptions: 0,

        abandonedSubscriptions: 0,

        missedRenewalWindows: 0,

        skipped: 0,
    };

    for (
        let i = 0;
        i < env.BILLING_BATCH_SIZE;
        i++
    ) {
        const action =
            await processNextBillingAction();

        if (action === null) {
            break;
        }

        summary.handled++;

        switch (action) {
            case "RENEWAL_GENERATED":
                summary.renewalsGenerated++;
                break;

            case "SCHEDULED_CANCELLATION":
                summary.scheduledCancellations++;
                break;

            case "SUBSCRIPTION_EXPIRED":
                summary.expiredSubscriptions++;
                break;

            case "INITIAL_PAYMENT_EXPIRED":
                summary.abandonedSubscriptions++;
                break;

            case "MISSED_RENEWAL_WINDOW":
                summary.missedRenewalWindows++;
                break;

            case "SKIPPED":
                summary.skipped++;
                return summary;
        }
    }

    return summary;
};