import type {
    Request,
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    createPlanSchema,
    updatePlanSchema,
    createPlanPriceSchema,
    listPlansSchema,
    listPlanPricesSchema,
    planIdSchema,
} from "./plan.validation.js";

import * as planService from "./plan.service.js";

const getTenantId = (req: Request): string => {
    if (!req.tenant) {
        throw new AppError(
            "Tenant context required",
            403
        );
    }

    return req.tenant.id;
};

const getPlanId = (req: Request): string => {
    return planIdSchema.parse(req.params.id);
};

export const create: RequestHandler = async (
    req,
    res
) => {
    const input = createPlanSchema.parse(req.body);

    const plan = await planService.createPlan(
        getTenantId(req),
        input
    );

    res.status(201).json({
        success: true,
        message: "Plan created successfully",
        data: plan,
    });
};

export const list: RequestHandler = async (
    req,
    res
) => {
    const input = listPlansSchema.parse(req.query);

    const result = await planService.listPlans(
        getTenantId(req),
        input
    );

    res.status(200).json({
        success: true,
        data: result.plans,
        pagination: result.pagination,
    });
};

export const getById: RequestHandler = async (
    req,
    res
) => {
    const plan = await planService.getPlanById(
        getTenantId(req),
        getPlanId(req)
    );

    res.status(200).json({
        success: true,
        data: plan,
    });
};

export const update: RequestHandler = async (
    req,
    res
) => {
    const input = updatePlanSchema.parse(req.body);

    const plan = await planService.updatePlan(
        getTenantId(req),
        getPlanId(req),
        input
    );

    res.status(200).json({
        success: true,
        message: "Plan updated successfully",
        data: plan,
    });
};

export const createPrice: RequestHandler = async (
    req,
    res
) => {
    const input = createPlanPriceSchema.parse(req.body);

    const price = await planService.createPlanPrice(
        getTenantId(req),
        getPlanId(req),
        input
    );

    res.status(201).json({
        success: true,
        message: "New pricing version created",
        data: price,
    });
};

export const listPrices: RequestHandler = async (
    req,
    res
) => {
    const input = listPlanPricesSchema.parse(req.query);

    const result = await planService.getPlanPrices(
        getTenantId(req),
        getPlanId(req),
        input
    );

    res.status(200).json({
        success: true,
        plan: result.plan,
        data: result.prices,
        pagination: result.pagination,
    });
};

export const activate: RequestHandler = async (
    req,
    res
) => {
    const plan = await planService.changePlanStatus(
        getTenantId(req),
        getPlanId(req),
        "ACTIVE"
    );

    res.status(200).json({
        success: true,
        message: "Plan activated successfully",
        data: plan,
    });
};

export const deactivate: RequestHandler = async (
    req,
    res
) => {
    const plan = await planService.changePlanStatus(
        getTenantId(req),
        getPlanId(req),
        "INACTIVE"
    );

    res.status(200).json({
        success: true,
        message: "Plan deactivated successfully",
        data: plan,
    });
};