import { AppError } from "../../utils/AppError.js";

import type {
    SubscriptionStatus,
} from "../../../generated/prisma/enums.js";

const allowedTransitions: Record<
    SubscriptionStatus,
    readonly SubscriptionStatus[]
> = {
    PENDING: ["ACTIVE", "CANCELLED"],

    ACTIVE: ["PAST_DUE", "CANCELLED"],

    PAST_DUE: ["ACTIVE", "CANCELLED", "EXPIRED"],

    CANCELLED: [],

    EXPIRED: [],
};

export const canTransition = (
    currentStatus: SubscriptionStatus,
    nextStatus: SubscriptionStatus
): boolean => {
    return allowedTransitions[currentStatus]
        .includes(nextStatus);
};

export const assertTransition = (
    currentStatus: SubscriptionStatus,
    nextStatus: SubscriptionStatus
): void => {
    if (!canTransition(currentStatus, nextStatus)) {
        throw new AppError(
            `Invalid subscription transition: ${currentStatus} -> ${nextStatus}`,
            409
        );
    }
};