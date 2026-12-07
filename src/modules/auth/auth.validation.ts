import { z } from "zod";

export const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),

    email: z
        .email()
        .max(254)
        .transform((email) => email.toLowerCase()),

    password: z
        .string()
        .min(12)
        .max(72),

    organizationName: z.string().trim().min(2).max(120),
});

export const loginSchema = z.object({
    email: z
        .email()
        .max(254)
        .transform((email) => email.toLowerCase()),

    password: z.string().min(1).max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;