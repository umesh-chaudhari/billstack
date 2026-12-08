import { z } from "zod";

const amountSchema = z
    .number()
    .int()
    .min(1)
    .max(100_000_000);

const currencySchema = z.literal("INR");

export const planIdSchema = z.cuid2();

export const createPlanSchema = z.object({
    name: z.string().trim().min(2).max(100),

    description: z
        .string()
        .trim()
        .min(1)
        .max(1000)
        .nullable()
        .optional(),

    amount: amountSchema,

    currency: currencySchema.default("INR"),
}).strict();

export const updatePlanSchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),

    description: z
        .string()
        .trim()
        .min(1)
        .max(1000)
        .nullable()
        .optional(),
})
    .strict()
    .refine(
        (data) => Object.keys(data).length > 0,
        {
            message: "At least one field must be provided",
        }
    );

export const createPlanPriceSchema = z.object({
    amount: amountSchema,

    currency: currencySchema.default("INR"),
}).strict();

export const listPlansSchema = z.object({
    page: z.coerce
        .number()
        .int()
        .min(1)
        .max(10000)
        .default(1),

    limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(10),

    status: z
        .enum(["ACTIVE", "INACTIVE"])
        .optional(),

    search: z
        .string()
        .trim()
        .max(100)
        .optional(),
}).strict();

export const listPlanPricesSchema = z.object({
    page: z.coerce.number().int().min(1).max(10000)
        .default(1),

    limit: z.coerce.number().int().min(1).max(100)
        .default(10),
}).strict();

export type CreatePlanInput =
    z.infer<typeof createPlanSchema>;

export type UpdatePlanInput =
    z.infer<typeof updatePlanSchema>;

export type CreatePlanPriceInput =
    z.infer<typeof createPlanPriceSchema>;

export type ListPlansInput =
    z.infer<typeof listPlansSchema>;

export type ListPlanPricesInput =
    z.infer<typeof listPlanPricesSchema>;