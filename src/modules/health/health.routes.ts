import { Router } from "express";

import { prisma } from "../../config/prisma.js";

import {
    rateLimitRedis,
} from "../../middleware/rateLimiter.js";

const router = Router();

router.get("/live", (_req, res) => {

    res.status(200).json({
        status: "UP",
    });

});

router.get("/ready", async (_req, res) => {

    try {

        await prisma.$queryRaw`SELECT 1`;

        if (rateLimitRedis.status !== "ready") {

            throw new Error(
                "Redis connection unavailable"
            );

        }

        const redisResponse =
            await rateLimitRedis.ping();

        if (redisResponse !== "PONG") {

            throw new Error(
                "Unexpected Redis response"
            );

        }

        res.status(200).json({
            status: "READY",
        });

    } catch {

        res.status(503).json({
            status: "NOT_READY",
        });

    }

});

export default router;