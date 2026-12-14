import type {
    CorsOptions,
} from "cors";

import { env } from "./env.js";

import { AppError } from "../utils/AppError.js";

const allowedOrigins = new Set(
    env.CORS_ALLOWED_ORIGINS
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean)
);

export const corsOptions: CorsOptions = {

    origin: (origin, callback) => {

        if (!origin) {
            // Postman and server-to-server requests.
            return callback(null, true);
        }

        if (allowedOrigins.has(origin)) {
            return callback(null, true);
        }

        return callback(
            new AppError(
                "Origin is not allowed",
                403
            )
        );
    },

    methods: [
        "GET",
        "POST",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],

    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "x-tenant-id",
    ],

    exposedHeaders: [
        "x-request-id",
        "RateLimit",
        "RateLimit-Policy",
        "Retry-After",
    ],

    credentials: false,

    maxAge: 600,
};