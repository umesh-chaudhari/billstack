import type {
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    listAuditLogsSchema,
} from "./audit.validation.js";

import {
    listAuditLogs,
} from "./audit.service.js";

export const list: RequestHandler =
    async (req, res) => {

        if (!req.tenant) {
            throw new AppError(
                "Tenant context required",
                403
            );
        }

        const input =
            listAuditLogsSchema.parse(
                req.query
            );

        const result =
            await listAuditLogs(
                req.tenant.id,

                input
            );

        res.status(200).json({
            success: true,

            data: result.logs,

            pagination: result.pagination,
        });
    };