import type {
    Request,
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    createPaymentOrderSchema,
    verifyPaymentSchema,
    listPaymentsSchema,
    paymentIdSchema,
} from "./payment.validation.js";

import * as service from "./payment.service.js";

const getTenantId = (req: Request): string => {
    if (!req.tenant) {
        throw new AppError(
            "Tenant context required",
            403
        );
    }

    return req.tenant.id;
};

export const createOrder: RequestHandler = async (
    req,
    res
) => {
    const input =
        createPaymentOrderSchema.parse(req.body);

    const result =
        await service.createPaymentOrder(
            getTenantId(req),
            input
        );

    res.status(200).json({
        success: true,
        data: result,
    });
};

export const verify: RequestHandler = async (
    req,
    res
) => {
    const input =
        verifyPaymentSchema.parse(req.body);

    const result = await service.verifyPayment(
        getTenantId(req),
        input
    );

    const allocation =
        result.payment.allocationStatus;

    const message =
        allocation === "APPLIED"
            ? "Payment verified and applied successfully"
            : allocation === "REVIEW_REQUIRED"
                ? "Payment captured but requires reconciliation"
                : "Payment recorded; invoice is not paid";

    res.status(200).json({
        success: true,
        message,
        data: result,
    });
};

export const list: RequestHandler = async (
    req,
    res
) => {
    const input =
        listPaymentsSchema.parse(req.query);

    const result = await service.listPayments(
        getTenantId(req),
        input
    );

    res.status(200).json({
        success: true,
        data: result.payments,
        pagination: result.pagination,
    });
};

export const getById: RequestHandler = async (
    req,
    res
) => {
    const paymentId =
        paymentIdSchema.parse(req.params.id);

    const payment = await service.getPaymentById(
        getTenantId(req),
        paymentId
    );

    res.status(200).json({
        success: true,
        data: payment,
    });
};