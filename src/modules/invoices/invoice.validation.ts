import { z } from "zod";

export const invoiceIdSchema = z.string().cuid();

export const listInvoicesSchema = z.object({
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
        "OPEN",
        "OVERDUE",
        "PAID",
        "VOID",
    ]).optional(),

    type: z.enum([
        "INITIAL",
        "RENEWAL",
    ]).optional(),

    subscriptionId: z.string().cuid().optional(),

    customerId: z.string().cuid().optional(),

    search: z.string()
        .trim()
        .max(100)
        .optional(),
}).strict();

export type ListInvoicesInput =
    z.infer<typeof listInvoicesSchema>;