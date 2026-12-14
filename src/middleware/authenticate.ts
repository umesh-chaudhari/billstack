import jwt from "jsonwebtoken";

import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import {RequestHandler} from "express";
import {
    updateRequestContext,
} from "../utils/requestContext.js";

export const authenticate: RequestHandler = async (
    req,
    _res,
    next
) => {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
        return next(
            new AppError("Authentication token required", 401)
        );
    }

    const token = authorization.slice(7).trim();

    if (!token) {
        return next(
            new AppError("Authentication token required", 401)
        );
    }

    try {
        const decoded = jwt.verify(
            token,
            env.JWT_ACCESS_SECRET,
            {
                algorithms: ["HS256"],
                issuer: "billstack-api",
                audience: "billstack-client",
            }
        );
        if (
            typeof decoded === "string" ||
            !decoded.sub
        ) {
            return next(
                new AppError("Invalid authentication token", 401)
            );
        }

        const user = await prisma.user.findUnique({
            where: {
                id: decoded.sub,
            },
            select: {
                id: true,
            },
        });

        if (!user) {
            return next(
                new AppError("User no longer exists", 401)
            );
        }

        req.auth = {
            userId: user.id,
        };
        updateRequestContext({
            userId: req.auth.userId,
        });

        return next();
    } catch (error) {
        if (
            error instanceof jwt.TokenExpiredError ||
            error instanceof jwt.JsonWebTokenError
        ) {
            return next(
                new AppError("Invalid or expired token", 401)
            );
        }

        return next(error);
    }
};