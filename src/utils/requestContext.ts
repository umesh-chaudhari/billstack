import { AsyncLocalStorage } from "node:async_hooks";

import type {
    MemberRole,
} from "../../generated/prisma/enums.js";

export type ExecutionContext = {
    requestId: string;

    source: string;

    userId?: string;

    tenantId?: string;

    role?: MemberRole;
};

export const requestContext =
    new AsyncLocalStorage<ExecutionContext>();

export const getRequestContext = () => {
    return requestContext.getStore();
};

export const updateRequestContext = (
    data: Partial<ExecutionContext>
) => {
    const context = requestContext.getStore();

    if (context) {
        Object.assign(context, data);
    }
};