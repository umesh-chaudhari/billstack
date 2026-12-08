import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import type {
    CreateCustomerInput,
    UpdateCustomerInput,
    ListCustomersInput,
} from "./customer.validation.js";

const handleCustomerConflict = (error: unknown): never => {
    if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2002"
    ) {
        throw new AppError(
            "A customer with this email already exists",
            409
        );
    }

    throw error;
};

export const createCustomer = async (
    tenantId: string,
    input: CreateCustomerInput
) => {
    try {
        return await prisma.customer.create({
            data: {
                ...input,
                tenantId,
            },
        });
    } catch (error) {
        handleCustomerConflict(error);
    }
};

export const listCustomers = async (
    tenantId: string,
    input: ListCustomersInput
) => {
    const { page, limit, search } = input;

    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {
        tenantId,
        deletedAt: null,
    };

    if (search) {
        where.OR = [
            {
                name: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                email: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                phone: {
                    contains: search,
                },
            },
        ];
    }

    const [customers, total] = await prisma.$transaction(
        [
            prisma.customer.findMany({
                where,
                skip,
                take: limit,
                orderBy: [
                    { createdAt: "desc" },
                    { id: "desc" },
                ],
            }),

            prisma.customer.count({ where }),
        ],
        {
            isolationLevel: "RepeatableRead",
        }
    );

    return {
        customers,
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

export const getCustomerById = async (
    tenantId: string,
    customerId: string
) => {
    const customer = await prisma.customer.findFirst({
        where: {
            id: customerId,
            tenantId,
            deletedAt: null,
        },
    });

    if (!customer) {
        throw new AppError("Customer not found", 404);
    }

    return customer;
};

export const updateCustomer = async (
    tenantId: string,
    customerId: string,
    input: UpdateCustomerInput
) => {
    try {
        return await prisma.customer.update({
            where: {
                tenantId_id: {
                    tenantId,
                    id: customerId,
                },
                deletedAt: null,
            },
            data: input,
        });
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2025"
        ) {
            throw new AppError("Customer not found", 404);
        }

        handleCustomerConflict(error);
    }
};

export const deleteCustomer = async (
    tenantId: string,
    customerId: string
) => {
    await prisma.$transaction(
        async (tx) => {
            const customers = await tx.$queryRaw<
                { id: string }[]
            >`
        SELECT "id"
        FROM "Customer"
        WHERE "tenantId" = ${tenantId}
          AND "id" = ${customerId}
          AND "deletedAt" IS NULL
        FOR UPDATE
      `;

            if (customers.length === 0) {
                throw new AppError(
                    "Customer not found",
                    404
                );
            }

            const liveSubscription =
                await tx.subscription.findFirst({
                    where: {
                        tenantId,
                        customerId,

                        status: {
                            in: [
                                "PENDING",
                                "ACTIVE",
                                "PAST_DUE",
                            ],
                        },
                    },

                    select: {
                        id: true,
                    },
                });

            if (liveSubscription) {
                throw new AppError(
                    "Cannot delete a customer with live subscriptions",
                    409
                );
            }

            await tx.customer.update({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: customerId,
                    },
                },

                data: {
                    deletedAt: new Date(),
                },
            });
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );
};

export const restoreCustomer = async (
    tenantId: string,
    customerId: string
) => {
    try {
        return await prisma.customer.update({
            where: {
                tenantId_id: {
                    tenantId,
                    id: customerId,
                },
                deletedAt: {
                    not: null,
                },
            },
            data: {
                deletedAt: null,
            },
        });
    } catch (error) {
        if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "P2025"
        ) {
            throw new AppError(
                "Deleted customer not found",
                404
            );
        }

        throw error;
    }
};