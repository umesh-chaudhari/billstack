import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/AppError.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";

import type {
    CreatePlanInput,
    UpdatePlanInput,
    CreatePlanPriceInput,
    ListPlansInput,
    ListPlanPricesInput,
} from "./plan.validation.js";

const currentPriceInclude = {
    prices: {
        orderBy: {
            version: "desc",
        },
        take: 1,
    },
} satisfies Prisma.PlanInclude;

type PlanWithPrice = Prisma.PlanGetPayload<{
    include: typeof currentPriceInclude;
}>;

const formatPlan = (record: PlanWithPrice) => {
    const { prices, ...plan } = record;

    const currentPrice = prices[0];

    if (
        !currentPrice ||
        currentPrice.version !== plan.priceVersion
    ) {
        throw new AppError(
            "Plan pricing integrity error",
            500
        );
    }

    return {
        ...plan,
        currentPrice,
    };
};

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

const handlePlanError = (error: unknown): never => {
    if (hasPrismaErrorCode(error, "P2002")) {
        throw new AppError(
            "A conflicting plan or price record already exists",
            409
        );
    }

    if (hasPrismaErrorCode(error, "P2025")) {
        throw new AppError("Plan not found", 404);
    }

    throw error;
};


export const createPlan = async (
    tenantId: string,
    input: CreatePlanInput
) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const plan = await tx.plan.create({
                data: {
                    tenantId,
                    name: input.name,
                    description: input.description,
                    status: "ACTIVE",
                    interval: "MONTHLY",
                    priceVersion: 1,
                },
            });

            const price = await tx.planPrice.create({
                data: {
                    tenantId,
                    planId: plan.id,
                    amount: input.amount,
                    currency: input.currency,
                    version: 1,
                },
            });

            return {
                ...plan,
                currentPrice: price,
            };
        });
    } catch (error) {
        return handlePlanError(error);
    }
};

export const listPlans = async (
    tenantId: string,
    input: ListPlansInput
) => {
    const { page, limit, status, search } = input;

    const where: Prisma.PlanWhereInput = {
        tenantId,
    };

    if (status) {
        where.status = status;
    }

    if (search) {
        where.OR = [
            {
                name: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                description: {
                    contains: search,
                    mode: "insensitive",
                },
            },
        ];
    }

    const [plans, total] = await prisma.$transaction(
        [
            prisma.plan.findMany({
                where,
                skip: (page - 1) * limit,
                take: limit,
                orderBy: [
                    { createdAt: "desc" },
                    { id: "desc" },
                ],
                include: currentPriceInclude,
            }),

            prisma.plan.count({ where }),
        ],
        {
            isolationLevel: "RepeatableRead",
        }
    );

    return {
        plans: plans.map(formatPlan),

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

export const getPlanById = async (
    tenantId: string,
    planId: string
) => {
    const plan = await prisma.plan.findUnique({
        where: {
            tenantId_id: {
                tenantId,
                id: planId,
            },
        },

        include: currentPriceInclude,
    });

    if (!plan) {
        throw new AppError("Plan not found", 404);
    }

    return formatPlan(plan);
};

export const updatePlan = async (
    tenantId: string,
    planId: string,
    input: UpdatePlanInput
) => {
    try {
        const plan = await prisma.plan.update({
            where: {
                tenantId_id: {
                    tenantId,
                    id: planId,
                },
            },

            data: input,

            include: currentPriceInclude,
        });

        return formatPlan(plan);
    } catch (error) {
        return handlePlanError(error);
    }
};

export const createPlanPrice = async (
    tenantId: string,
    planId: string,
    input: CreatePlanPriceInput
) => {
    try {
        return await prisma.$transaction(async (tx) => {
            const plan = await tx.plan.update({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: planId,
                    },
                },

                data: {
                    priceVersion: {
                        increment: 1,
                    },
                },

                select: {
                    id: true,
                    status: true,
                    priceVersion: true,
                },
            });

            if (plan.status !== "ACTIVE") {
                throw new AppError(
                    "Cannot change pricing of an inactive plan",
                    409
                );
            }

            const previousPrice =
                await tx.planPrice.findUnique({
                    where: {
                        tenantId_planId_version: {
                            tenantId,
                            planId,
                            version: plan.priceVersion - 1,
                        },
                    },
                });

            if (!previousPrice) {
                throw new AppError(
                    "Plan pricing integrity error",
                    500
                );
            }

            if (
                previousPrice.amount === input.amount &&
                previousPrice.currency === input.currency
            ) {
                throw new AppError(
                    "New price is identical to the current price",
                    409
                );
            }

            return tx.planPrice.create({
                data: {
                    tenantId,
                    planId,
                    amount: input.amount,
                    currency: input.currency,
                    version: plan.priceVersion,
                },
            });
        });
    } catch (error) {
        return handlePlanError(error);
    }
};

export const getPlanPrices = async (
    tenantId: string,
    planId: string,
    input: ListPlanPricesInput
) => {
    const { page, limit } = input;

    return prisma.$transaction(
        async (tx) => {
            const plan = await tx.plan.findUnique({
                where: {
                    tenantId_id: {
                        tenantId,
                        id: planId,
                    },
                },

                select: {
                    id: true,
                    name: true,
                    priceVersion: true,
                },
            });

            if (!plan) {
                throw new AppError("Plan not found", 404);
            }

            const where = {
                tenantId,
                planId,
            };

            const prices = await tx.planPrice.findMany({
                where,
                skip: (page - 1) * limit,
                take: limit,
                orderBy: {
                    version: "desc",
                },
            });

            const total = await tx.planPrice.count({
                where,
            });

            return {
                plan,

                prices: prices.map((price) => ({
                    ...price,
                    isCurrent:
                        price.version === plan.priceVersion,
                })),

                pagination: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit),
                    hasNextPage: page * limit < total,
                    hasPreviousPage: page > 1,
                },
            };
        },
        {
            isolationLevel: "RepeatableRead",
        }
    );
};
export const changePlanStatus = async (
    tenantId: string,
    planId: string,
    status: "ACTIVE" | "INACTIVE"
) => {
    try {
        const plan = await prisma.plan.update({
            where: {
                tenantId_id: {
                    tenantId,
                    id: planId,
                },
            },

            data: {
                status,
            },

            include: currentPriceInclude,
        });

        return formatPlan(plan);
    } catch (error) {
        return handlePlanError(error);
    }
};