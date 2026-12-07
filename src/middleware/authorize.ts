import type { RequestHandler } from "express";

import { AppError } from "../utils/AppError.js";

type MemberRole =
    | "OWNER"
    | "ADMIN"
    | "BILLING_MANAGER"
    | "VIEWER";

export const authorizeRoles = (
    ...allowedRoles: MemberRole[]
): RequestHandler => {
    return (req, _res, next) => {
        if (!req.tenant) {
            return next(
                new AppError(
                    "Tenant context is required",
                    400
                )
            );
        }

        if (!allowedRoles.includes(req.tenant.role)) {
            return next(
                new AppError(
                    "You do not have permission to perform this action",
                    403
                )
            );
        }

        return next();
    };
};