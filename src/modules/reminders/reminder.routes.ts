import { Router } from "express";

import { z } from "zod";

import { authenticate } from
        "../../middleware/authenticate.js";

import { tenantContext } from
        "../../middleware/tenantContext.js";

import { authorizeRoles } from
        "../../middleware/authorize.js";

import { asyncHandler } from
        "../../utils/asyncHandler.js";

import { AppError } from
        "../../utils/AppError.js";

import {
    listPaymentReminders,
} from "./reminder.service.js";

const router = Router();

const querySchema = z.object({
    page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(10),
}).strict();

router.use(asyncHandler(authenticate));

router.use(asyncHandler(tenantContext));

router.get(
    "/",

    authorizeRoles(
        "OWNER",
        "ADMIN",
        "BILLING_MANAGER",
        "VIEWER"
    ),

    asyncHandler(async (req, res) => {
        if (!req.tenant) {
            throw new AppError(
                "Tenant context required",
                403
            );
        }

        const { page, limit } =
            querySchema.parse(req.query);

        const result =
            await listPaymentReminders(
                req.tenant.id,
                page,
                limit
            );

        res.status(200).json({
            success: true,

            data: result.reminders,

            pagination: result.pagination,
        });
    })
);

export default router;