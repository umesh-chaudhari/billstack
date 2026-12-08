import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";

import type {
    ListInvoicesInput,
} from "./invoice.validation.js";

const invoiceInclude = {
    items: {
        orderBy: {
            id: "asc",
        },
    },

    subscription: {
        select: {
            id: true,
            customerId: true,
            planId: true,
            status: true,
        },
    },
} satisfies Prisma.InvoiceInclude;

const INITIAL_PAYMENT_WINDOW_MS =
    7 * 24 * 60 * 60 * 1000;

const generateInvoiceNumber = async (
    tx: Prisma.TransactionClient,
    tenantId: string
): Promise<string> => {
    const tenant = await tx.tenant.update({
        where: {
            id: tenantId,
        },

        data: {
            invoiceSequence: {
                increment: 1,
            },
        },

        select: {
            invoiceSequence: true,
        },
    });

    return `INV-${String(
        tenant.invoiceSequence
    ).padStart(6, "0")}`;
};

export const createInitialInvoice = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    subscriptionId: string
) => {
    // Caller must hold the subscription row lock,
    // or have created the subscription in this transaction.

    const subscription = await tx.subscription.findUnique({
        where: {
            tenantId_id: {
                tenantId,
                id: subscriptionId,
            },
        },

        include: {
            customer: {
                select: {
                    name: true,
                    email: true,
                    address: true,
                },
            },

            planPrice: {
                include: {
                    plan: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
        },
    });

    if (!subscription) {
        throw new AppError(
            "Subscription not found",
            404
        );
    }

    const existingInvoice = await tx.invoice.findUnique({
        where: {
            tenantId_subscriptionId_billingCycle: {
                tenantId,
                subscriptionId,
                billingCycle: 0,
            },
        },

        include: invoiceInclude,
    });

    if (existingInvoice) {
        return existingInvoice;
    }

    if (subscription.status !== "PENDING") {
        throw new AppError(
            "Initial invoice requires a pending subscription",
            409
        );
    }

    const invoiceNumber = await generateInvoiceNumber(
        tx,
        tenantId
    );

    const issuedAt = new Date();

    const dueAt = new Date(
        issuedAt.getTime() + INITIAL_PAYMENT_WINDOW_MS
    );

    const subtotal = subscription.amount;
    const taxAmount = 0;
    const total = subtotal + taxAmount;

    const invoice = await tx.invoice.create({
        data: {
            tenantId,
            subscriptionId,

            invoiceNumber,
            type: "INITIAL",
            status: "OPEN",
            billingCycle: 0,

            customerName: subscription.customer.name,
            customerEmail: subscription.customer.email,
            customerAddress: subscription.customer.address,

            subtotal,
            taxAmount,
            total,
            amountPaid: 0,
            currency: subscription.currency,

            issuedAt,
            dueAt,
        },
    });

    await tx.invoiceItem.create({
        data: {
            tenantId,
            invoiceId: invoice.id,

            description:
                `${subscription.planPrice.plan.name} - Monthly subscription`,

            quantity: 1,
            unitAmount: subscription.amount,
            amount: subscription.amount,
        },
    });

    return tx.invoice.findUniqueOrThrow({
        where: {
            tenantId_id: {
                tenantId,
                id: invoice.id,
            },
        },

        include: invoiceInclude,
    });
};

export const listInvoices = async (
    tenantId: string,
    input: ListInvoicesInput
) => {
    const {
        page,
        limit,
        status,
        type,
        subscriptionId,
        customerId,
        search,
    } = input;

    const where: Prisma.InvoiceWhereInput = {
        tenantId,
    };

    if (status) {
        where.status = status;
    }

    if (type) {
        where.type = type;
    }

    if (subscriptionId) {
        where.subscriptionId = subscriptionId;
    }

    if (customerId) {
        where.subscription = {
            customerId,
        };
    }

    if (search) {
        where.OR = [
            {
                invoiceNumber: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                customerName: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                customerEmail: {
                    contains: search,
                    mode: "insensitive",
                },
            },
        ];
    }

    const [invoices, total] = await prisma.$transaction(
        [
            prisma.invoice.findMany({
                where,

                skip: (page - 1) * limit,
                take: limit,

                orderBy: [
                    { issuedAt: "desc" },
                    { id: "desc" },
                ],

                include: {
                    subscription: {
                        select: {
                            id: true,
                            customerId: true,
                            planId: true,
                            status: true,
                        },
                    },
                },
            }),

            prisma.invoice.count({
                where,
            }),
        ],

        {
            isolationLevel: "RepeatableRead",
        }
    );

    return {
        invoices,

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

export const getInvoiceById = async (
    tenantId: string,
    invoiceId: string
) => {
    const invoice = await prisma.invoice.findUnique({
        where: {
            tenantId_id: {
                tenantId,
                id: invoiceId,
            },
        },

        include: invoiceInclude,
    });

    if (!invoice) {
        throw new AppError(
            "Invoice not found",
            404
        );
    }

    return invoice;
};

export const voidOutstandingInvoices = async (
    tx: Prisma.TransactionClient,
    tenantId: string,
    subscriptionId: string
) => {
    // Caller must hold the subscription row lock.

    return tx.invoice.updateMany({
        where: {
            tenantId,
            subscriptionId,

            status: {
                in: ["OPEN", "OVERDUE"],
            },
        },

        data: {
            status: "VOID",
            voidedAt: new Date(),
        },
    });
};