import { z } from "zod";

export const createPaymentOrderSchema = z.object({
    invoiceId: z.cuid2(),
}).strict();

export const verifyPaymentSchema = z.object({
    paymentOrderId: z.cuid2(),

    razorpay_order_id: z.string()
        .regex(/^order_[a-zA-Z0-9]+$/),

    razorpay_payment_id: z.string()
        .regex(/^pay_[a-zA-Z0-9]+$/),

    razorpay_signature: z.string()
        .regex(/^[a-fA-F0-9]{64}$/),
}).strict();

export const paymentIdSchema = z.string().cuid();

export const listPaymentsSchema = z.object({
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

    invoiceId: z.string().cuid().optional(),

    status: z.enum([
        "AUTHORIZED",
        "CAPTURED",
        "FAILED",
        "REFUNDED",
    ]).optional(),
}).strict();

export type CreatePaymentOrderInput =
    z.infer<typeof createPaymentOrderSchema>;

export type VerifyPaymentInput =
    z.infer<typeof verifyPaymentSchema>;

export type ListPaymentsInput =
    z.infer<typeof listPaymentsSchema>;