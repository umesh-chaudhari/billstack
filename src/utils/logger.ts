import {
    getRequestContext,
} from "./requestContext.js";

type LogLevel =
    | "INFO"
    | "WARN"
    | "ERROR";

type LogMetadata =
    Record<string, unknown>;

export const log = (
    level: LogLevel,

    message: string,

    metadata: LogMetadata = {}
) => {
    const context = getRequestContext();

    const entry = {
        timestamp: new Date().toISOString(),

        level,

        message,

        requestId:
            context?.requestId ?? null,

        tenantId:
            context?.tenantId ?? null,

        userId:
            context?.userId ?? null,

        source:
            context?.source ?? "SYSTEM",

        metadata,
    };

    const serialized = JSON.stringify(entry);

    switch (level) {
        case "ERROR":
            console.error(serialized);
            break;

        case "WARN":
            console.warn(serialized);
            break;

        default:
            console.info(serialized);
    }
};