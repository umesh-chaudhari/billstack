import { randomUUID } from "node:crypto";

import type {
    RequestHandler,
} from "express";

import {
    requestContext,
} from "../utils/requestContext.js";

export const initializeRequestContext:
    RequestHandler = (req, res, next) => {

    const requestId = randomUUID();

    res.setHeader(
        "x-request-id",
        requestId
    );

    requestContext.run(
        {
            requestId,

            source: "HTTP_API",
        },

        () => next()
    );
};