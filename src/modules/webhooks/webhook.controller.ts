import type {
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    receiveWebhook,
} from "./webhook.service.js";

export const handleRazorpayWebhook: RequestHandler =
    async (req, res) => {
        const signature =
            req.get("x-razorpay-signature");

        const eventId =
            req.get("x-razorpay-event-id");

        if (!signature || !eventId) {
            throw new AppError(
                "Missing webhook headers",
                400
            );
        }

        if (!Buffer.isBuffer(req.body)) {
            throw new AppError(
                "Webhook requires a raw request body",
                400
            );
        }

        const result = await receiveWebhook(
            req.body,
            signature,
            eventId
        );

        res.status(200).json({
            success: true,
            received: result.accepted,
            duplicate: result.duplicate,
        });
    };