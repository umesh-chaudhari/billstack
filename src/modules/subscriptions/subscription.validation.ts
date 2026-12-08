import { z } from "zod";

export const subscriptionIdSchema = z.cuid2();

export const createSubscriptionSchema = z.object({
    customerId: z.cuid2(),

    planId: z.cuid2(),
}).strict();

export const cancelSubscriptionSchema = z.object({
    mode: z.enum([
        "IMMEDIATE",
        "PERIOD_END",
    ]).default("PERIOD_END"),

    reason: z.string()
        .trim()
        .min(1)
        .max(500)
        .optional(),
}).strict();

export const listSubscriptionsSchema = z.object({
    page: z.coerce.number()
        .int()
        .min(1)
        .max(10000)
        .default(1),

    limit: z.coerce.number()
        .int()
        .min(1)
        .max(100)
        .default(10),

    status: z.enum([
        "PENDING",
        "ACTIVE",
        "PAST_DUE",
        "CANCELLED",
        "EXPIRED",
    ]).optional(),

    customerId: z.string().cuid().optional(),

    planId: z.string().cuid().optional(),

    search: z.string()
        .trim()
        .max(100)
        .optional(),
}).strict();

export type CreateSubscriptionInput =
    z.infer<typeof createSubscriptionSchema>;

export type CancelSubscriptionInput =
    z.infer<typeof cancelSubscriptionSchema>;

export type ListSubscriptionsInput =
    z.infer<typeof listSubscriptionsSchema>;