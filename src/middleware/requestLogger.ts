import type {
    RequestHandler,
} from "express";

import {
    getRequestContext,
    requestContext,
} from "../utils/requestContext.js";

import { log } from "../utils/logger.js";

export const requestLogger:
    RequestHandler = (req, res, next) => {

    const startedAt = process.hrtime.bigint();

    const context = getRequestContext();

    let logged = false;

    const writeLog = (
        aborted: boolean
    ) => {
        if (logged) {
            return;
        }

        logged = true;

        const durationMs = Number(
            process.hrtime.bigint() -
            startedAt
        ) / 1_000_000;

        const metadata = {
            method: req.method,

            route:
                req.route?.path
                    ? `${req.baseUrl}${req.route.path}`
                    : "unmatched",

            statusCode:
                aborted
                    ? null
                    : res.statusCode,

            durationMs:
                Math.round(durationMs * 100) / 100,

            aborted,
        };

        const write = () => {
            log(
                aborted || res.statusCode >= 400
                    ? "WARN"
                    : "INFO",

                "HTTP request completed",

                metadata
            );
        };

        if (context) {
            requestContext.run(context, write);
        } else {
            write();
        }
    };

    res.once("finish", () => {
        writeLog(false);
    });

    res.once("close", () => {
        if (!res.writableFinished) {
            writeLog(true);
        }
    });

    next();
};