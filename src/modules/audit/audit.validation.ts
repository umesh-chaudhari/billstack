import { z } from "zod";

import {
    AuditAction,

    AuditEntityType,
} from "../../../generated/prisma/enums.js";

export const listAuditLogsSchema = z.object({

    page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(20),

    action: z.enum(AuditAction).optional(),

    entityType:
        z.enum(AuditEntityType).optional(),

    entityId:
        z.cuid2().optional(),

    actorUserId:
        z.cuid2().optional(),

    requestId:
        z.string().max(255).optional(),

}).strict();

export type ListAuditLogsInput =
    z.infer<typeof listAuditLogsSchema>;