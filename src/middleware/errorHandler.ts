import type {
    ErrorRequestHandler,
    RequestHandler,
} from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError.js";

export const notFoundHandler: RequestHandler = (
    req,
    _res,
    next
) => {
    next(
        new AppError(
            `Route not found: ${req.method} ${req.originalUrl}`,
            404
        )
    );
};

export const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next
) => {
    if (res.headersSent) {
        return _next(error);
    }
    if (error instanceof ZodError) {
        res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: error.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message,
            })),
        });

        return;
    }

    if (error instanceof AppError) {
        res.status(error.statusCode).json({
            success: false,
            message: error.message,
        });
        return;
    }
    if (
        error instanceof SyntaxError &&
        "type" in error &&
        error.type === "entity.parse.failed"
    ) {
        res.status(400).json({
            success: false,
            message: "Malformed JSON request body",
        });

        return;
    }

    // Log the full error on the server, not in the API response.
    console.error("Unhandled application error:", error);

    res.status(500).json({
        success: false,
        message: "Internal server error",
    });
};