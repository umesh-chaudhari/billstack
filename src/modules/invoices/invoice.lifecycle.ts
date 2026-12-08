import { AppError } from "../../utils/AppError.js";

import type {
    InvoiceStatus,
} from "../../../generated/prisma/enums.js";

const allowedTransitions: Record<
    InvoiceStatus,
    readonly InvoiceStatus[]
> = {
    OPEN: ["PAID", "OVERDUE", "VOID"],

    OVERDUE: ["PAID", "VOID"],

    PAID: [],

    VOID: [],
};

export const canTransition = (
    currentStatus: InvoiceStatus,
    nextStatus: InvoiceStatus
): boolean => {
    return allowedTransitions[currentStatus]
        .includes(nextStatus);
};

export const assertTransition = (
    currentStatus: InvoiceStatus,
    nextStatus: InvoiceStatus
): void => {
    if (!canTransition(currentStatus, nextStatus)) {
        throw new AppError(
            `Invalid invoice transition: ${currentStatus} -> ${nextStatus}`,
            409
        );
    }
};