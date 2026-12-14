import IORedis from "ioredis";

import { env } from "./env.js";

export const createProducerConnection = () => {
    return new IORedis(env.REDIS_URL, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 10000,
    });
};

export const createWorkerConnection = () => {
    return new IORedis(env.REDIS_URL, {
        maxRetriesPerRequest: null,
        connectTimeout: 10000,
    });
};

export const createRateLimiterConnection = () => {
    return new IORedis(env.REDIS_URL, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: true,
        connectTimeout: 10000,
    });
};