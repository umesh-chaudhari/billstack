import { randomUUID } from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";

import {
    createRazorpayOrder,
    fetchRazorpayPayment,
} from "../../integrations/razorpay/razorpay.client.js";

import type {
    RazorpayPayment,
} from "../../integrations/razorpay/razorpay.client.js";

import {
    verifyPaymentSignature,
} from "../../integrations/razorpay/razorpay.signature.js";

import {PaymentStatus} from "../../../generated/prisma/enums";

import {
    createInitialBillingPeriod,
} from "../../utils/billingDate.js";

import {
    getTenantPaymentIntegration,
    resolvePaymentCredentials,
} from "./payment.integration.js";

import {
    isInvoiceEligibleForPayment,
} from "./payment.eligibility.js";

import {
    assertTransition as assertSubscriptionTransition,
} from "../subscriptions/subscription.lifecycle.js";

import {
    writeAuditLog,
} from "../audit/audit.service.js";

import type {
    CreatePaymentOrderInput,
    VerifyPaymentInput,
    ListPaymentsInput,
} from "./payment.validation.js";

const assertInvoicePayable = (
    invoice: {
        status: string;
        total: number;
        amountPaid: number;
        currency: string;
        dueAt: Date;
    }
) => {
    if (!["OPEN", "OVERDUE"].includes(invoice.status)) {
        throw new AppError(
            "Invoice is not payable",
            409
        );
    }

    if (invoice.amountPaid !== 0) {
        throw new AppError(
            "Invoice already has a payment",
            409
        );
    }

    if (
        invoice.total < 100 ||
        invoice.currency !== "INR"
    ) {
        throw new AppError(
            "Unsupported invoice amount or currency",
            409
        );
    }
    if (invoice.dueAt <= new Date()) {
        throw new AppError(
            "Invoice payment deadline has expired",
            409
        );
    }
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
};

export const createPaymentOrder = async (
    tenantId: string,
    input: CreatePaymentOrderInput
) => {
    const integration =
        await getTenantPaymentIntegration(tenantId);

    const credentials =
        resolvePaymentCredentials(integration);

    const reservation = await prisma.$transaction(
        async (tx) => {
            const reference = await tx.invoice.findUnique({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: input.invoiceId,
                    },
                },

                select: {
                    subscriptionId: true,
                },
            });

            if (!reference) {
                throw new AppError(
                    "Invoice not found",
                    404
                );
            }

            await lockSubscription(
                tx,
                tenantId,
                reference.subscriptionId
            );

            const invoice =
                await tx.invoice.findUniqueOrThrow({
                    where: {
                        tenantId_id: {
                            tenantId,
                            id: input.invoiceId,
                        },
                    },

                    include: {
                        subscription: true,
                    },
                });

            assertInvoicePayable(invoice);

            // Renewal processing will be added later.
            if (
                !isInvoiceEligibleForPayment(
                    invoice,
                    invoice.subscription,
                    new Date()
                )
            ) {
                throw new AppError(
                    "Invoice cannot currently accept payment",
                    409
                );
            }

            const existing =
                await tx.paymentOrder.findUnique({
                    where: {
                        tenantId_invoiceId: {
                            tenantId,
                            invoiceId: invoice.id,
                        },
                    },
                });

            if (existing) {
                if (
                    existing.status === "CREATED" &&
                    existing.providerOrderId &&
                    existing.integrationId === integration.id
                ) {
                    return {
                        order: existing,
                        shouldCreate: false,
                    };
                }

                throw new AppError(
                    "Payment order is being processed or requires reconciliation",
                    409
                );
            }

            const order = await tx.paymentOrder.create({
                data: {
                    tenantId,
                    invoiceId: invoice.id,
                    integrationId: integration.id,

                    receipt: randomUUID(),

                    amount: invoice.total,
                    currency: invoice.currency,

                    status: "CREATING",
                },
            });

            return {
                order,
                shouldCreate: true,
            };
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );

    let order = reservation.order;

    if (reservation.shouldCreate) {
        try {
            const providerOrder =
                await createRazorpayOrder(credentials, {
                    amount: order.amount,
                    currency: order.currency,
                    receipt: order.receipt,

                    notes: {
                        billstack_order_id: order.id,
                        invoice_id: order.invoiceId,
                    },
                });

            if (
                providerOrder.amount !== order.amount ||
                providerOrder.currency !== order.currency ||
                providerOrder.receipt !== order.receipt ||
                providerOrder.status !== "created"
            ) {
                throw new AppError(
                    "Payment provider order mismatch",
                    502
                );
            }

            order = await prisma.paymentOrder.update({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: order.id,
                    },
                },

                data: {
                    providerOrderId: providerOrder.id,
                    status: "CREATED",
                },
            });
        } catch (error) {
            await prisma.paymentOrder.updateMany({
                where: {
                    tenantId,
                    id: order.id,
                    status: "CREATING",
                },

                data: {
                    status: "UNKNOWN",
                },
            });

            throw error;
        }
    }

    const payableInvoice =
        await prisma.invoice.findUnique({
            where: {
                tenantId_id: {
                    tenantId,
                    id: order.invoiceId,
                },
            },

            include: {
                subscription: true,
            },
        });

    if (
        !payableInvoice ||

        !isInvoiceEligibleForPayment(
            payableInvoice,
            payableInvoice.subscription,
            new Date()
        ) ||

        !order.providerOrderId
    ) {
        throw new AppError(
            "Invoice is no longer payable",
            409
        );
    }

    return {
        paymentOrderId: order.id,
        invoiceId: order.invoiceId,

        checkout: {
            key: credentials.keyId,
            order_id: order.providerOrderId,
            amount: order.amount,
            currency: order.currency,

            name: "BillStack Test Merchant",
            description: payableInvoice.invoiceNumber,

            prefill: {
                name: payableInvoice.customerName,
                email: payableInvoice.customerEmail,
            },
        },
    };
};

export const applyVerifiedPayment = async (
    tenantId: string,
    paymentOrderId: string,
    providerPayment: RazorpayPayment,
    source:
        | "CHECKOUT_VERIFICATION"
        | "WEBHOOK_WORKER"
        | "RECONCILIATION_WORKER"
    = "CHECKOUT_VERIFICATION"

) => {
    return prisma.$transaction(
        async (tx) => {
            const reference = await tx.paymentOrder.findUnique({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: paymentOrderId,
                    },
                },

                include: {
                    invoice: {
                        select: {
                            subscriptionId: true,
                        },
                    },
                },
            });

            if (!reference) {
                throw new AppError(
                    "Payment order not found",
                    404
                );
            }

            await lockSubscription(
                tx,
                tenantId,
                reference.invoice.subscriptionId
            );

            const order = await tx.paymentOrder.findUniqueOrThrow({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: paymentOrderId,
                    },
                },

                include: {
                    invoice: {
                        include: {
                            subscription: true,
                        },
                    },
                },
            });

            if (
                !order.providerOrderId ||
                providerPayment.order_id !== order.providerOrderId
            ) {
                throw new AppError(
                    "Payment does not belong to this order",
                    409
                );
            }

            const existingPayment =
                await tx.payment.findUnique({
                    where: {
                        providerPaymentId: providerPayment.id,
                    },
                });

            if (
                existingPayment &&
                (
                    existingPayment.tenantId !== tenantId ||
                    existingPayment.paymentOrderId !== order.id
                )
            ) {
                throw new AppError(
                    "Payment ownership mismatch",
                    409
                );
            }

            // Repeated verification must not apply money twice.
            if (
                existingPayment &&
                existingPayment.allocationStatus !== "UNALLOCATED"
            ) {
                return {
                    payment: existingPayment,
                    invoice: order.invoice,
                };
            }

            const now = new Date();

            const status =
                providerPayment.status === "captured" &&
                providerPayment.captured
                    ? PaymentStatus.CAPTURED
                    : providerPayment.status === "authorized"
                        ? PaymentStatus.AUTHORIZED
                        : providerPayment.status === "failed"
                            ? PaymentStatus.FAILED
                            : null;

            if (!status) {
                throw new AppError(
                    "Unsupported provider payment status",
                    409
                );
            }

            // Prevent older events from downgrading known states.
            if (
                existingPayment &&
                (
                    existingPayment.status === "CAPTURED" ||
                    existingPayment.status === "REFUNDED" ||
                    (
                        existingPayment.status === "FAILED" &&
                        status === "AUTHORIZED"
                    )
                )
            ) {
                return {
                    payment: existingPayment,
                    invoice: order.invoice,
                };
            }

            const paymentData = {
                amount: providerPayment.amount,
                currency: providerPayment.currency,

                status,

                method: providerPayment.method ?? null,

                failureCode:
                    providerPayment.error_code ?? null,

                capturedAt:
                    status === "CAPTURED"
                        ? existingPayment?.capturedAt ?? now
                        : null,

                providerCreatedAt: new Date(
                    providerPayment.created_at * 1000
                ),

                verifiedAt: now,
            };

            const payment = existingPayment
                ? await tx.payment.update({
                    where: {
                        id: existingPayment.id,
                    },
                    data: paymentData,
                })
                : await tx.payment.create({
                    data: {
                        tenantId,
                        paymentOrderId: order.id,

                        providerPaymentId: providerPayment.id,

                        ...paymentData,
                    },
                });

            if (status !== "CAPTURED") {
                return {
                    payment,
                    invoice: order.invoice,
                };
            }

            const invoice = order.invoice;
            const subscription = invoice.subscription;

            const canApply =
                providerPayment.amount === order.amount &&
                providerPayment.currency === order.currency &&
                order.amount === invoice.total &&
                order.currency === invoice.currency &&
                order.status === "CREATED" &&
                isInvoiceEligibleForPayment(
                    invoice,
                    subscription,
                    now
                );

            if (!canApply) {
                const flaggedPayment = await tx.payment.update({
                    where: {
                        id: payment.id,
                    },

                    data: {
                        allocationStatus: "REVIEW_REQUIRED",
                    },
                });

                await writeAuditLog(tx, {
                    tenantId,

                    systemSource: source,

                    action: "PAYMENT_REVIEW_REQUIRED",

                    entityType: "PAYMENT",

                    entityId: flaggedPayment.id,

                    after: {
                        status: "CAPTURED",

                        allocationStatus:
                            "REVIEW_REQUIRED",
                    },

                    metadata: {
                        invoiceId: invoice.id,

                        subscriptionId: subscription.id,

                        providerPaymentId:
                        providerPayment.id,

                        amount: providerPayment.amount,
                    },
                });


                return {
                    payment: flaggedPayment,
                    invoice,
                };
            }

            let periodStart: Date;
            let periodEnd: Date;

            let subscriptionUpdate:
                Prisma.SubscriptionUncheckedUpdateInput;

            if (invoice.type === "INITIAL") {

                assertSubscriptionTransition(
                    subscription.status,
                    "ACTIVE"
                );

                const billingPeriod =
                    createInitialBillingPeriod(now);

                periodStart =
                    billingPeriod.currentPeriodStart;

                periodEnd =
                    billingPeriod.currentPeriodEnd;

                subscriptionUpdate = {
                    ...billingPeriod,

                    status: "ACTIVE",

                    billingCycle: 0,

                    graceEndsAt: null,
                };

            } else {

                if (
                    !invoice.periodStart ||
                    !invoice.periodEnd
                ) {
                    throw new AppError(
                        "Renewal invoice billing period is missing",
                        500
                    );
                }

                assertSubscriptionTransition(
                    subscription.status,
                    "ACTIVE"
                );

                periodStart = invoice.periodStart;

                periodEnd = invoice.periodEnd;

                subscriptionUpdate = {
                    status: "ACTIVE",
                    billingCycle: invoice.billingCycle,
                    currentPeriodStart: periodStart,
                    currentPeriodEnd: periodEnd,
                    nextBillingAt: periodEnd,
                    graceEndsAt: null,
                };
            }

            const paidInvoice = await tx.invoice.update({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: invoice.id,
                    },
                },
                data: {
                    status: "PAID",
                    amountPaid: invoice.total,
                    paidAt: now,
                    periodStart,
                    periodEnd,
                },
            });

            const activeSubscription =
                await tx.subscription.update({
                    where: {
                        tenantId_id: {
                            tenantId,
                            id: subscription.id,
                        },
                    },

                    data: subscriptionUpdate,
                });

            await tx.paymentOrder.update({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: order.id,
                    },
                },

                data: {
                    status: "PAID",
                },
            });

            const appliedPayment =
                await tx.payment.update({
                    where: {
                        id: payment.id,
                    },

                    data: {
                        allocationStatus: "APPLIED",
                    },
                });


            await writeAuditLog(tx, {
                tenantId,

                systemSource: source,

                action: "PAYMENT_ALLOCATED",

                entityType: "PAYMENT",

                entityId: appliedPayment.id,

                after: {
                    status: "CAPTURED",

                    allocationStatus: "APPLIED",

                    amount: appliedPayment.amount,

                    currency: appliedPayment.currency,
                },

                metadata: {
                    providerPaymentId:
                    providerPayment.id,

                    invoiceId: invoice.id,

                    subscriptionId: subscription.id,
                },
            });

            await writeAuditLog(tx, {
                tenantId,

                systemSource: source,

                action: "INVOICE_PAID",

                entityType: "INVOICE",

                entityId: invoice.id,

                before: {
                    status: invoice.status,

                    amountPaid: invoice.amountPaid,
                },

                after: {
                    status: "PAID",

                    amountPaid: invoice.total,
                },

                metadata: {
                    paymentId: appliedPayment.id,
                },
            });

            await writeAuditLog(tx, {
                tenantId,

                systemSource: source,

                action:
                    invoice.type === "INITIAL"
                        ? "SUBSCRIPTION_ACTIVATED"
                        : "SUBSCRIPTION_RENEWED",

                entityType: "SUBSCRIPTION",

                entityId: subscription.id,

                before: {
                    status: subscription.status,

                    billingCycle: subscription.billingCycle,
                },

                after: {
                    status: activeSubscription.status,

                    billingCycle:
                    activeSubscription.billingCycle,

                    currentPeriodStart:
                        periodStart.toISOString(),

                    currentPeriodEnd:
                        periodEnd.toISOString(),
                },

                metadata: {
                    invoiceId: invoice.id,

                    paymentId: appliedPayment.id,
                },
            });


            return {
                payment: appliedPayment,
                invoice: paidInvoice,
                subscription: activeSubscription,
            };
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );
};


export const listPayments = async (
    tenantId: string,
    input: ListPaymentsInput
) => {
    const {
        page,
        limit,
        invoiceId,
        status,
    } = input;

    const where: Prisma.PaymentWhereInput = {
        tenantId,
    };

    if (status) {
        where.status = status;
    }

    if (invoiceId) {
        where.paymentOrder = {
            invoiceId,
        };
    }

    const [payments, total] =
        await prisma.$transaction(
            [
                prisma.payment.findMany({
                    where,

                    skip: (page - 1) * limit,
                    take: limit,

                    orderBy: [
                        { createdAt: "desc" },
                        { id: "desc" },
                    ],

                    include: {
                        paymentOrder: {
                            select: {
                                id: true,
                                invoiceId: true,
                                providerOrderId: true,
                                status: true,
                            },
                        },
                    },
                }),

                prisma.payment.count({
                    where,
                }),
            ],

            {
                isolationLevel: "RepeatableRead",
            }
        );

    return {
        payments,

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

export const getPaymentById = async (
    tenantId: string,
    paymentId: string
) => {
    const payment = await prisma.payment.findUnique({
        where: {
            tenantId_id: {
                tenantId,
                id: paymentId,
            },
        },

        include: {
            paymentOrder: {
                include: {
                    invoice: {
                        select: {
                            id: true,
                            invoiceNumber: true,
                            status: true,
                            total: true,
                        },
                    },
                },
            },
        },
    });

    if (!payment) {
        throw new AppError(
            "Payment not found",
            404
        );
    }

    return payment;
};

export const verifyPayment = async (
    tenantId: string,
    input: VerifyPaymentInput
) => {
    const order = await prisma.paymentOrder.findUnique({
        where: {
            tenantId_id: {
                tenantId,
                id: input.paymentOrderId,
            },
        },

        include: {
            integration: true,
        },
    });

    if (!order) {
        throw new AppError(
            "Payment order not found",
            404
        );
    }

    if (
        !order.providerOrderId ||
        order.providerOrderId !== input.razorpay_order_id
    ) {
        throw new AppError(
            "Invalid payment order reference",
            400
        );
    }

    const credentials =
        resolvePaymentCredentials(order.integration);

    const validSignature = verifyPaymentSignature(
        order.providerOrderId,
        input.razorpay_payment_id,
        input.razorpay_signature,
        credentials.keySecret
    );

    if (!validSignature) {
        throw new AppError(
            "Invalid payment signature",
            400
        );
    }

    const providerPayment =
        await fetchRazorpayPayment(
            credentials,
            input.razorpay_payment_id
        );

    if (
        providerPayment.id !== input.razorpay_payment_id
    ) {
        throw new AppError(
            "Payment provider response mismatch",
            502
        );
    }

    return await applyVerifiedPayment(
        tenantId,
        order.id,
        providerPayment
    );
};