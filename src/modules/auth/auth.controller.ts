import type { RequestHandler } from "express";

import {
    loginSchema,
    registerSchema,
} from "./auth.validation.js";

import {
    getCurrentUser,
    loginUser,
    registerUser,
} from "./auth.service.js";

import { AppError } from "../../utils/AppError.js";

export const register: RequestHandler = async (
    req,
    res
) => {
    const validation = registerSchema.safeParse(req.body);

    if (!validation.success) {
        throw new AppError(
            "Invalid registration data",
            400
        );
    }

    const result = await registerUser(validation.data);

    res.status(201).json({
        success: true,
        message: "Organization registered successfully",
        data: result,
    });
};

export const login: RequestHandler = async (
    req,
    res
) => {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
        throw new AppError(
            "Invalid email or password format",
            400
        );
    }

    const result = await loginUser(validation.data);

    res.status(200).json({
        success: true,
        message: "Login successful",
        data: result,
    });
};

export const me: RequestHandler = async (
    req,
    res
) => {
    if (!req.auth) {
        throw new AppError(
            "Authentication required",
            401
        );
    }

    const user = await getCurrentUser(req.auth.userId);

    res.status(200).json({
        success: true,
        data: user,
    });
};