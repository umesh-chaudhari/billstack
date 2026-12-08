import type {
    Request,
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    createSubscriptionSchema,
    cancelSubscriptionSchema,
    listSubscriptionsSchema,
    subscriptionIdSchema,
} from "./subscription.validation.js";

import * as service from "./subscription.service.js";

const getTenantId = (req: Request): string => {
    if (!req.tenant) {
        throw new AppError(
            "Tenant context required",
            403
        );
    }

    return req.tenant.id;
};

const getSubscriptionId = (
    req: Request
): string => {
    return subscriptionIdSchema.parse(
        req.params.id
    );
};

export const create: RequestHandler = async (
    req,
    res
) => {
    const input = createSubscriptionSchema.parse(
        req.body
    );

    const subscription =
        await service.createSubscription(
            getTenantId(req),
            input
        );

    res.status(201).json({
        success: true,
        message: "Subscription created successfully",
        data: subscription,
    });
};

export const list: RequestHandler = async (
    req,
    res
) => {
    const input = listSubscriptionsSchema.parse(
        req.query
    );

    const result = await service.listSubscriptions(
        getTenantId(req),
        input
    );

    res.status(200).json({
        success: true,
        data: result.subscriptions,
        pagination: result.pagination,
    });
};

export const getById: RequestHandler = async (
    req,
    res
) => {
    const subscription =
        await service.getSubscriptionById(
            getTenantId(req),
            getSubscriptionId(req)
        );

    res.status(200).json({
        success: true,
        data: subscription,
    });
};

export const cancel: RequestHandler = async (
    req,
    res
) => {
    const input = cancelSubscriptionSchema.parse(
        req.body ?? {}
    );

    const subscription =
        await service.cancelSubscription(
            getTenantId(req),
            getSubscriptionId(req),
            input
        );

    res.status(200).json({
        success: true,
        message: subscription.cancelAtPeriodEnd
            ? "Subscription cancellation scheduled"
            : "Subscription cancelled",
        data: subscription,
    });
};

export const undoCancel: RequestHandler = async (
    req,
    res
) => {
    const subscription =
        await service.undoCancellation(
            getTenantId(req),
            getSubscriptionId(req)
        );

    res.status(200).json({
        success: true,
        message: "Scheduled cancellation withdrawn",
        data: subscription,
    });
};