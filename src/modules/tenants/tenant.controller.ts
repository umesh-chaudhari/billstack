import type { RequestHandler } from "express";

import { AppError } from "../../utils/AppError.js";
import {getUserTenants} from "./tenants.service";

export const listTenants: RequestHandler = async (
    req,
    res
) => {
    if (!req.auth) {
        throw new AppError(
            "Authentication required",
            401
        );
    }

    const tenants = await getUserTenants(
        req.auth.userId
    );

    res.status(200).json({
        success: true,
        count: tenants.length,
        data: tenants,
    });
};