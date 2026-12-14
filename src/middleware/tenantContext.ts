import type { RequestHandler } from "express";

import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/AppError.js";
import {
    updateRequestContext,
} from "../utils/requestContext.js";

export const tenantContext: RequestHandler = async (
    req,
    _res,
    next
) => {
    if (!req.auth) {
        return next(
            new AppError("Authentication required", 401)
        );
    }

    const tenantId = req.header("x-tenant-id");

    if (!tenantId) {
        return next(
            new AppError("Tenant ID is required", 400)
        );
    }

    const membership = await prisma.membership.findUnique({
        where: {
            tenantId_userId: {
                tenantId,
                userId: req.auth.userId,
            },
        },
        select: {
            role: true,
            tenant: {
                select: {
                    id: true,
                    name: true,
                    slug: true,
                    status: true,
                },
            },
        },
    });

    if (!membership) {
        return next(
            new AppError(
                "You do not have access to this organization",
                403
            )
        );
    }

    if (membership.tenant.status !== "ACTIVE") {
        return next(
            new AppError(
                "This organization is currently suspended",
                403
            )
        );
    }

    req.tenant = {
        id: membership.tenant.id,
        name: membership.tenant.name,
        slug: membership.tenant.slug,
        role: membership.role,
    };

    updateRequestContext({
        tenantId: req.tenant.id,

        role: req.tenant.role,
    });

    return next();
};