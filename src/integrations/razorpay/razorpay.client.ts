import { z } from "zod";

import { AppError } from "../../utils/AppError.js";

export type RazorpayCredentials = {
    keyId: string;
    keySecret: string;
};

const BASE_URL = "https://api.razorpay.com/v1";


const orderSchema = z.object({
    id: z.string(),
    amount: z.number().int(),
    amount_paid: z.number().int(),
    currency: z.string(),
    receipt: z.string().nullable(),
    status: z.enum(["created", "attempted", "paid"]),
});

const paymentSchema = z.object({
    id: z.string(),
    order_id: z.string().nullable(),
    amount: z.number().int().positive(),
    currency: z.string(),
    status: z.string(),
    captured: z.boolean(),
    method: z.string().nullish(),
    error_code: z.string().nullish(),
    created_at: z.number().int(),
});

const orderCollectionSchema = z.object({
    items: z.array(orderSchema),
});

export const findRazorpayOrdersByReceipt = async (
    credentials: RazorpayCredentials,

    receipt: string
): Promise<RazorpayOrder[]> => {

    const params = new URLSearchParams({
        receipt,
        count: "100",
    });

    const response = await request(
        credentials,
        `/orders?${params.toString()}`,
        "GET"
    );

    const result =
        orderCollectionSchema.safeParse(response);

    if (!result.success) {
        throw new AppError(
            "Invalid provider order collection",
            502
        );
    }

    return result.data.items.filter(
        order => order.receipt === receipt
    );
};

const paymentCollectionSchema = z.object({
    items: z.array(paymentSchema),
});

export const fetchRazorpayOrderPayments = async (
    credentials: RazorpayCredentials,

    orderId: string
): Promise<RazorpayPayment[]> => {

    const response = await request(
        credentials,

        `/orders/${encodeURIComponent(orderId)}/payments`,

        "GET"
    );

    const result =
        paymentCollectionSchema.safeParse(response);

    if (!result.success) {
        throw new AppError(
            "Invalid provider payment collection",
            502
        );
    }

    return result.data.items;
};

export type RazorpayOrder =
    z.infer<typeof orderSchema>;

export type RazorpayPayment =
    z.infer<typeof paymentSchema>;

const request = async (
    credentials: RazorpayCredentials,
    path: string,
    method: "GET" | "POST",
    body?: Record<string, unknown>
): Promise<unknown> => {
    const auth = Buffer.from(
        `${credentials.keyId}:${credentials.keySecret}`
    ).toString("base64");

    let response: Response;

    try {
        response = await fetch(`${BASE_URL}${path}`, {
            method,

            headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/json",
                Accept: "application/json",
            },

            body: body ? JSON.stringify(body) : undefined,

            signal: AbortSignal.timeout(15000),
        });
    } catch {
        throw new AppError(
            "Payment provider is temporarily unavailable",
            502
        );
    }

    if (!response.ok) {
        console.error(
            "Razorpay request failed",
            {
                path,
                method,
                status: response.status,
            }
        );

        throw new AppError(
            "Payment provider rejected the request",
            502
        );
    }

    try {
        return await response.json();
    } catch {
        throw new AppError(
            "Invalid response from payment provider",
            502
        );
    }
};

export const createRazorpayOrder = async (
    credentials: RazorpayCredentials,
    input: {
        amount: number;
        currency: string;
        receipt: string;
        notes: Record<string, string>;
    }
): Promise<RazorpayOrder> => {
    const response = await request(
        credentials,
        "/orders",
        "POST",
        {
            ...input,
            partial_payment: false,
        }
    );

    const result = orderSchema.safeParse(response);

    if (!result.success) {
        throw new AppError(
            "Invalid payment order response",
            502
        );
    }

    return result.data;
};

export const fetchRazorpayPayment = async (
    credentials: RazorpayCredentials,
    paymentId: string
): Promise<RazorpayPayment> => {
    const response = await request(
        credentials,
        `/payments/${encodeURIComponent(paymentId)}`,
        "GET"
    );

    const result = paymentSchema.safeParse(response);

    if (!result.success) {
        throw new AppError(
            "Invalid payment response",
            502
        );
    }

    return result.data;
};