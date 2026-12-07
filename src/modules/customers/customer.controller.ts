import type {
    Request,
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    createCustomerSchema,
    updateCustomerSchema,
    listCustomersSchema,
    customerIdSchema,
} from "./customer.validation.js";

import * as customerService from "./customer.service.js";

const getTenantId = (req: Request): string => {
    if (!req.tenant) {
        throw new AppError("Tenant context required", 403);
    }

    return req.tenant.id;
};

const getCustomerId = (req: Request): string => {
    const result = customerIdSchema.safeParse(
        req.params.id
    );

    if (!result.success) {
        throw new AppError("Invalid customer ID", 400);
    }

    return result.data;
};

export const create: RequestHandler = async (req, res) => {
    const tenantId = getTenantId(req);

    const input = createCustomerSchema.parse(req.body);

    const customer = await customerService.createCustomer(
        tenantId,
        input
    );

    res.status(201).json({
        success: true,
        message: "Customer created successfully",
        data: customer,
    });
};

export const list: RequestHandler = async (req, res) => {
    const tenantId = getTenantId(req);

    const input = listCustomersSchema.parse(req.query);

    const result = await customerService.listCustomers(
        tenantId,
        input
    );

    res.status(200).json({
        success: true,
        data: result.customers,
        pagination: result.pagination,
    });
};

export const getById: RequestHandler = async (req, res) => {
    const customer = await customerService.getCustomerById(
        getTenantId(req),
        getCustomerId(req)
    );

    res.status(200).json({
        success: true,
        data: customer,
    });
};

export const update: RequestHandler = async (req, res) => {
    const input = updateCustomerSchema.parse(req.body);

    const customer = await customerService.updateCustomer(
        getTenantId(req),
        getCustomerId(req),
        input
    );

    res.status(200).json({
        success: true,
        message: "Customer updated successfully",
        data: customer,
    });
};

export const remove: RequestHandler = async (req, res) => {
    await customerService.deleteCustomer(
        getTenantId(req),
        getCustomerId(req)
    );

    res.status(204).send();
};

export const restore: RequestHandler = async (req, res) => {
    const customer = await customerService.restoreCustomer(
        getTenantId(req),
        getCustomerId(req)
    );

    res.status(200).json({
        success: true,
        message: "Customer restored successfully",
        data: customer,
    });
};