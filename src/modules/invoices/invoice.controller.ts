import type {
    Request,
    RequestHandler,
} from "express";

import { AppError } from "../../utils/AppError.js";

import {
    invoiceIdSchema,
    listInvoicesSchema,
} from "./invoice.validation.js";

import * as service from "./invoice.service.js";

const getTenantId = (req: Request): string => {
    if (!req.tenant) {
        throw new AppError(
            "Tenant context required",
            403
        );
    }

    return req.tenant.id;
};

export const list: RequestHandler = async (
    req,
    res
) => {
    const input = listInvoicesSchema.parse(
        req.query
    );

    const result = await service.listInvoices(
        getTenantId(req),
        input
    );

    res.status(200).json({
        success: true,
        data: result.invoices,
        pagination: result.pagination,
    });
};

export const getById: RequestHandler = async (
    req,
    res
) => {
    const invoiceId = invoiceIdSchema.parse(
        req.params.id
    );

    const invoice = await service.getInvoiceById(
        getTenantId(req),
        invoiceId
    );

    res.status(200).json({
        success: true,
        data: invoice,
    });
};