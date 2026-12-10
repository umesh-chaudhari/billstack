import express, { Router } from "express";

import {
    asyncHandler,
} from "../../utils/asyncHandler.js";

import {
    handleRazorpayWebhook,
} from "./webhook.controller.js";

const router = Router();

router.post(
    "/razorpay",

    express.raw({
        type: "application/json",
        limit: "256kb",
        inflate: false,
    }),

    asyncHandler(handleRazorpayWebhook)
);

export default router;