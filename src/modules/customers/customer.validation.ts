import { z } from "zod";

export const createCustomerSchema = z.object({
    name: z.string().trim().min(2).max(100),

    email: z
        .email()
        .max(254)
        .transform((value) => value.toLowerCase()),

    phone: z
        .string()
        .trim()
        .regex(/^\+?[1-9]\d{7,14}$/)
        .nullable()
        .optional(),

    address: z
        .string()
        .trim()
        .min(1)
        .max(500)
        .nullable()
        .optional(),
}).strict();

export const updateCustomerSchema =
    createCustomerSchema.partial().refine(
        (data) => Object.keys(data).length > 0,
        {
            message: "At least one field must be provided",
        }
    );

export const listCustomersSchema = z.object({
    page: z.coerce.number().int().min(1).max(10000)
        .default(1),

    limit: z.coerce.number().int().min(1).max(100)
        .default(10),

    search: z.string().trim().max(100).optional(),
}).strict();

export const customerIdSchema = z.string().cuid();

export type CreateCustomerInput =
    z.infer<typeof createCustomerSchema>;

export type UpdateCustomerInput =
    z.infer<typeof updateCustomerSchema>;

export type ListCustomersInput =
    z.infer<typeof listCustomersSchema>;