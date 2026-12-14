import {
    rateLimit,
} from "express-rate-limit";

import {
    RedisStore,
} from "rate-limit-redis";

import {
    createRateLimiterConnection,
} from "../config/redis.js";

import { env } from "../config/env.js";

import { AppError } from "../utils/AppError.js";

import { log } from "../utils/logger.js";

export const rateLimitRedis =
    createRateLimiterConnection();

rateLimitRedis.on("ready", () => {
    log("INFO", "Rate limiter Redis connection ready");
});

rateLimitRedis.on("error", (error) => {
    log(
        "ERROR",
        `Rate limiter Redis connection failed: ${error.message}`
    );
});

const createStore = (
    prefix: string
) => {
    return new RedisStore({
        prefix,

        sendCommand: (
            command: string,

            ...args: string[]
        ) => rateLimitRedis.call(
            command,

            ...args
        ) as Promise<
            boolean |
            number |
            string |
            Array<boolean | number | string>
        >,
    });
};

export const apiRateLimiter = rateLimit({
    windowMs: 60 * 1000,

    limit: env.API_RATE_LIMIT,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    passOnStoreError: false,

    store: createStore(
        "billstack:rl:api:"
    ),

    message: {
        success: false,

        message:
            "Too many requests. Try again later.",
    },
});

export const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,

    limit: env.AUTH_RATE_LIMIT,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    passOnStoreError: false,

    store: createStore(
        "billstack:rl:auth:"
    ),

    message: {
        success: false,

        message:
            "Too many authentication attempts.",
    },
});

export const paymentRateLimiter = rateLimit({
    windowMs: 60 * 1000,

    limit: env.PAYMENT_RATE_LIMIT,

    standardHeaders: "draft-7",

    legacyHeaders: false,

    passOnStoreError: false,

    store: createStore(
        "billstack:rl:payment:"
    ),

    keyGenerator: (req) => {

        if (!req.tenant || !req.auth) {
            throw new AppError(
                "Authenticated tenant context required",

                403
            );
        }

        return `${req.tenant.id}:${req.auth.userId}`;
    },

    message: {
        success: false,

        message:
            "Too many payment requests.",
    },
});