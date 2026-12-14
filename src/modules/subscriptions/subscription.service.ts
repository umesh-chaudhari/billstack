import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";

import type {
    CreateSubscriptionInput,
    CancelSubscriptionInput,
    ListSubscriptionsInput,
} from "./subscription.validation.js";

import {
    assertTransition,
} from "./subscription.lifecycle.js";

import {
    createInitialInvoice,
    voidOutstandingInvoices,
} from "../invoices/invoice.service.js";
import {
    writeAuditLog,
} from "../audit/audit.service.js";

const liveStatuses = [
    "PENDING",
    "ACTIVE",
    "PAST_DUE",
] as const;

const subscriptionInclude = {
    customer: {
        select: {
            id: true,
            name: true,
            email: true,
        },
    },

    planPrice: {
        include: {
            plan: {
                select: {
                    id: true,
                    name: true,
                    interval: true,
                    status: true,
                },
            },
        },
    },
} satisfies Prisma.SubscriptionInclude;

const hasPrismaErrorCode = (
    error: unknown,
    code: string
): boolean => {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === code
    );
};

export const createSubscription = async (
    tenantId: string,
    input: CreateSubscriptionInput
) => {
    try {
        return await prisma.$transaction(
            async (tx) => {

                // Lock customer to coordinate with soft-deletion.
                const customerRows = await tx.$queryRaw<
                    { id: string }[]
                >`
          SELECT "id"
          FROM "Customer"
          WHERE "tenantId" = ${tenantId}
            AND "id" = ${input.customerId}
            AND "deletedAt" IS NULL
          FOR UPDATE
        `;

                if (customerRows.length === 0) {
                    throw new AppError(
                        "Customer not found",
                        404
                    );
                }

                // Lock plan to coordinate with price changes
                // and plan deactivation.
                const planRows = await tx.$queryRaw<
                    { id: string }[]
                >`
          SELECT "id"
          FROM "Plan"
          WHERE "tenantId" = ${tenantId}
            AND "id" = ${input.planId}
          FOR UPDATE
        `;

                if (planRows.length === 0) {
                    throw new AppError(
                        "Plan not found",
                        404
                    );
                }

                const plan = await tx.plan.findUnique({
                    where: {
                        tenantId_id: {
                            tenantId,
                            id: input.planId,
                        },
                    },
                });

                if (!plan) {
                    throw new AppError(
                        "Plan not found",
                        404
                    );
                }

                if (plan.status !== "ACTIVE") {
                    throw new AppError(
                        "Cannot subscribe to an inactive plan",
                        409
                    );
                }

                const currentPrice =
                    await tx.planPrice.findUnique({
                        where: {
                            tenantId_planId_version: {
                                tenantId,
                                planId: plan.id,
                                version: plan.priceVersion,
                            },
                        },
                    });

                if (!currentPrice) {
                    throw new AppError(
                        "Plan pricing integrity error",
                        500
                    );
                }

                const existingSubscription =
                    await tx.subscription.findFirst({
                        where: {
                            tenantId,
                            customerId: input.customerId,
                            planId: input.planId,
                            status: {
                                in: [...liveStatuses],
                            },
                        },

                        select: {
                            id: true,
                        },
                    });

                if (existingSubscription) {
                    throw new AppError(
                        "Customer already has a live subscription to this plan",
                        409
                    );
                }

                const subscription = await tx.subscription.create({
                    data: {
                        tenantId,
                        customerId: input.customerId,

                        planId: plan.id,
                        planPriceVersion: currentPrice.version,

                        amount: currentPrice.amount,
                        currency: currentPrice.currency,

                        status: "PENDING",
                    },

                    include: subscriptionInclude,
                });

                const invoice = await createInitialInvoice(
                    tx,
                    tenantId,
                    subscription.id
                );
                await writeAuditLog(tx, {
                    tenantId,

                    action: "SUBSCRIPTION_CREATED",

                    entityType: "SUBSCRIPTION",

                    entityId: subscription.id,

                    after: {
                        status: subscription.status,

                        customerId: subscription.customerId,

                        planId: subscription.planId,

                        amount: subscription.amount,

                        currency: subscription.currency,

                        planPriceVersion:
                        subscription.planPriceVersion,
                    },

                    metadata: {
                        invoiceId: invoice.id,

                        invoiceNumber: invoice.invoiceNumber,
                    },
                });

                await writeAuditLog(tx, {
                    tenantId,

                    action: "INVOICE_CREATED",

                    entityType: "INVOICE",

                    entityId: invoice.id,

                    after: {
                        status: invoice.status,

                        total: invoice.total,

                        billingCycle: invoice.billingCycle,

                        type: invoice.type,
                    },

                    metadata: {
                        subscriptionId: subscription.id,
                    },
                });

                return {
                    ...subscription,
                    initialInvoice: invoice,
                };
            },
            {
                isolationLevel: "ReadCommitted",
            }
        );
    } catch (error) {
        if (hasPrismaErrorCode(error, "P2002")) {
            throw new AppError(
                "A conflicting subscription already exists",
                409
            );
        }

        throw error;
    }
};

export const listSubscriptions = async (
    tenantId: string,
    input: ListSubscriptionsInput
) => {
    const {
        page,
        limit,
        status,
        customerId,
        planId,
        search,
    } = input;

    const where: Prisma.SubscriptionWhereInput = {
        tenantId,
    };

    if (status) {
        where.status = status;
    }

    if (customerId) {
        where.customerId = customerId;
    }

    if (planId) {
        where.planId = planId;
    }

    if (search) {
        where.OR = [
            {
                customer: {
                    name: {
                        contains: search,
                        mode: "insensitive",
                    },
                },
            },
            {
                customer: {
                    email: {
                        contains: search,
                        mode: "insensitive",
                    },
                },
            },
            {
                planPrice: {
                    plan: {
                        name: {
                            contains: search,
                            mode: "insensitive",
                        },
                    },
                },
            },
        ];
    }

    const [subscriptions, total] =
        await prisma.$transaction(
            [
                prisma.subscription.findMany({
                    where,

                    skip: (page - 1) * limit,
                    take: limit,

                    orderBy: [
                        { createdAt: "desc" },
                        { id: "desc" },
                    ],

                    include: subscriptionInclude,
                }),

                prisma.subscription.count({
                    where,
                }),
            ],

            {
                isolationLevel: "RepeatableRead",
            }
        );

    return {
        subscriptions,

        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
            hasPreviousPage: page > 1,
        },
    };
};

export const getSubscriptionById = async (
    tenantId: string,
    subscriptionId: string
) => {
    const subscription =
        await prisma.subscription.findUnique({
            where: {
                tenantId_id: {
                    tenantId,
                    id: subscriptionId,
                },
            },

            include: subscriptionInclude,
        });

    if (!subscription) {
        throw new AppError(
            "Subscription not found",
            404
        );
    }

    return subscription;
};

const lockSubscription = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    subscriptionId: string
) => {
    const rows = await tx.$queryRaw<
        { id: string }[]
    >`
    SELECT "id"
    FROM "Subscription"
    WHERE "tenantId" = ${tenantId}
      AND "id" = ${subscriptionId}
    FOR UPDATE
  `;

    if (rows.length === 0) {
        throw new AppError(
            "Subscription not found",
            404
        );
    }

    const subscription =
        await tx.subscription.findUnique({
            where: {
                tenantId_id: {
                    tenantId,
                    id: subscriptionId,
                },
            },

            include: subscriptionInclude,
        });

    if (!subscription) {
        throw new AppError(
            "Subscription not found",
            404
        );
    }

    return subscription;
};

export const cancelSubscription = async (
    tenantId: string,
    subscriptionId: string,
    input: CancelSubscriptionInput
) => {
    return prisma.$transaction(
        async (tx) => {
            const subscription =
                await lockSubscription(
                    tx,
                    tenantId,
                    subscriptionId
                );

            // Repeated cancellation has no additional effect.
            if (subscription.status === "CANCELLED") {
                return subscription;
            }

            if (subscription.status === "EXPIRED") {
                throw new AppError(
                    "Cannot cancel an expired subscription",
                    409
                );
            }

            const now = new Date();

            if (input.mode === "PERIOD_END") {

                if (
                    subscription.status !== "ACTIVE" ||
                    !subscription.currentPeriodEnd ||
                    subscription.currentPeriodEnd <= now
                ) {
                    throw new AppError(
                        "Period-end cancellation requires an active paid period. Use immediate cancellation instead.",
                        409
                    );
                }

                if (subscription.cancelAtPeriodEnd) {
                    return subscription;
                }

                const updatedSubscription =
                    await tx.subscription.update({
                        where: {
                            tenantId_id: {
                                tenantId,
                                id: subscriptionId,
                            },
                        },

                        data: {
                            cancelAtPeriodEnd: true,

                            cancelRequestedAt: now,

                            cancellationReason:
                                input.reason ?? null,
                        },

                        include: subscriptionInclude,
                    });

                await writeAuditLog(tx, {
                    tenantId,

                    action:
                        "SUBSCRIPTION_CANCELLATION_SCHEDULED",

                    entityType: "SUBSCRIPTION",

                    entityId: subscriptionId,

                    before: {
                        status: subscription.status,

                        cancelAtPeriodEnd: false,
                    },

                    after: {
                        status: subscription.status,

                        cancelAtPeriodEnd: true,
                    },

                    metadata: {
                        effectiveAt:
                            subscription.currentPeriodEnd
                                ?.toISOString() ?? null,
                    },
                });

                return updatedSubscription;
            }

            assertTransition(
                subscription.status,
                "CANCELLED"
            );
            await voidOutstandingInvoices(
                tx,
                tenantId,
                subscriptionId
            );

            const cancelledSubscription =
                await tx.subscription.update({
                    where: {
                        tenantId_id: {
                            tenantId,
                            id: subscriptionId,
                        },
                    },

                    data: {
                        status: "CANCELLED",

                        cancelAtPeriodEnd: false,

                        cancelRequestedAt: now,

                        cancelledAt: now,

                        endedAt: now,

                        nextBillingAt: null,

                        graceEndsAt: null,

                        cancellationReason:
                            input.reason ??
                            subscription.cancellationReason,
                    },

                    include: subscriptionInclude,
                });

            await writeAuditLog(tx, {
                tenantId,

                action: "SUBSCRIPTION_CANCELLED",

                entityType: "SUBSCRIPTION",

                entityId: subscriptionId,

                before: {
                    status: subscription.status,

                    cancelAtPeriodEnd:
                    subscription.cancelAtPeriodEnd,
                },

                after: {
                    status: "CANCELLED",

                    cancelAtPeriodEnd: false,

                    endedAt: now.toISOString(),
                },

                metadata: {
                    mode: "IMMEDIATE",
                },
            });

            return cancelledSubscription;
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );
};

export const undoCancellation = async (
    tenantId: string,
    subscriptionId: string
) => {
    return prisma.$transaction(
        async (tx) => {
            const subscription =
                await lockSubscription(
                    tx,
                    tenantId,
                    subscriptionId
                );

            const now = new Date();

            if (
                subscription.status !== "ACTIVE" ||
                !subscription.currentPeriodEnd ||
                subscription.currentPeriodEnd <= now
            ) {
                throw new AppError(
                    "Subscription cannot resume renewal",
                    409
                );
            }

            if (!subscription.cancelAtPeriodEnd) {
                return subscription;
            }

            const updatedSubscription =
                await tx.subscription.update({
                    where: {
                        tenantId_id: {
                            tenantId,
                            id: subscriptionId,
                        },
                    },

                    data: {
                        cancelAtPeriodEnd: false,

                        cancelRequestedAt: null,

                        cancellationReason: null,
                    },

                    include: subscriptionInclude,
                });

            await writeAuditLog(tx, {
                tenantId,

                action:
                    "SUBSCRIPTION_CANCELLATION_REVOKED",

                entityType: "SUBSCRIPTION",

                entityId: subscriptionId,

                before: {
                    cancelAtPeriodEnd: true,
                },

                after: {
                    cancelAtPeriodEnd: false,
                },
            });

            return updatedSubscription;
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );
};