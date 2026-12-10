import { z } from "zod";

export const supportedPaymentEvents = [
    "payment.authorized",
    "payment.captured",
    "payment.failed",
] as const;

export const webhookEnvelopeSchema = z.object({
    event: z.string().min(1).max(150),

    account_id: z.string().optional(),

    created_at: z.number().int().optional(),

    payload: z.record(
        z.string(),
        z.unknown()
    ),
});

export const paymentEventSchema = z.object({
    payload: z.object({
        payment: z.object({
            entity: z.object({
                id: z.string()
                    .regex(/^pay_[a-zA-Z0-9]+$/),

                order_id: z.string()
                    .regex(/^order_[a-zA-Z0-9]+$/)
                    .nullable(),

                amount: z.number().int().positive(),

                currency: z.string(),

                status: z.string(),

                captured: z.boolean().optional(),

                created_at: z.number().int(),
            }),
        }),
    }),
});