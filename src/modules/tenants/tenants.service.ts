import {prisma} from "../../config/prisma.js";

export const getUserTenants = async (
    userId: string
) => {
    return prisma.membership.findMany({
        where: {
            userId,
            tenant: {
                status: "ACTIVE",
            },
        },
        orderBy: {
            createdAt: "asc",
        },
        select: {
            id: true,
            role: true,
            createdAt: true,
            tenant: {
                select: {
                    id: true,
                    name: true,
                    slug: true,
                    status: true,
                    createdAt: true,
                },
            },
        },
    });
};