import { prisma } from "../../config/prisma.js";

import { AppError } from "../../utils/AppError.js";

import {
    getRequestContext,
} from "../../utils/requestContext.js";

import type {
    Prisma,
} from "../../../generated/prisma/client.js";
import type {
    ListAuditLogsInput,
} from "./audit.validation.js";

import type {
    AuditAction,

    AuditEntityType,
} from "../../../generated/prisma/enums.js";

type AuditInput = {
    tenantId: string;

    action: AuditAction;

    entityType: AuditEntityType;

    entityId: string;

    before?: Prisma.InputJsonObject;

    after?: Prisma.InputJsonObject;

    metadata?: Prisma.InputJsonObject;

    systemSource?: string;
};

export const writeAuditLog = async (
    tx: Prisma.TransactionClient,

    input: AuditInput
) => {
    const context = getRequestContext();

    const isUserAction =
        !input.systemSource &&
        Boolean(context?.userId);

    if (
        isUserAction &&
        (
            context?.tenantId !== input.tenantId ||
            !context.role
        )
    ) {
        throw new AppError(
            "Audit actor context is inconsistent",
            500
        );
    }

    if (
        !isUserAction &&
        !input.systemSource
    ) {
        throw new AppError(
            "System audit source is required",
            500
        );
    }

    return tx.auditLog.create({
        data: {
            tenantId: input.tenantId,

            actorType:
                isUserAction
                    ? "USER"
                    : "SYSTEM",

            actorUserId:
                isUserAction
                    ? context!.userId
                    : null,

            actorRole:
                isUserAction
                    ? context!.role
                    : null,

            source:
                input.systemSource ??
                context?.source ??
                "SYSTEM",

            action: input.action,

            entityType: input.entityType,

            entityId: input.entityId,

            requestId:
                context?.requestId ?? null,

            before: input.before,

            after: input.after,

            metadata: input.metadata,
        },
    });
};


export const listAuditLogs = async (
    tenantId: string,

    input: ListAuditLogsInput
) => {
    const {
        page,
        limit,
        action,
        entityType,
        entityId,
        actorUserId,
        requestId,
    } = input;

    const where: Prisma.AuditLogWhereInput = {
        tenantId,
    };

    if (action) {
        where.action = action;
    }

    if (entityType) {
        where.entityType = entityType;
    }

    if (entityId) {
        where.entityId = entityId;
    }

    if (actorUserId) {
        where.actorUserId = actorUserId;
    }

    if (requestId) {
        where.requestId = requestId;
    }

    const [logs, total] =
        await prisma.$transaction(
            [
                prisma.auditLog.findMany({
                    where,

                    skip: (page - 1) * limit,

                    take: limit,

                    orderBy: [
                        { createdAt: "desc" },
                        { id: "desc" },
                    ],
                }),

                prisma.auditLog.count({
                    where,
                }),
            ],

            {
                isolationLevel: "RepeatableRead",
            }
        );

    return {
        logs,

        pagination: {
            page,

            limit,

            total,

            totalPages:
                Math.ceil(total / limit),
        },
    };
};

