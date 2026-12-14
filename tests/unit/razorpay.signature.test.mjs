import {
    describe,
    test,
    expect,
} from "@jest/globals";

import { createHmac } from "node:crypto";

import {
    verifyPaymentSignature,
    verifyWebhookSignature,
} from "../../dist/src/integrations/razorpay/razorpay.signature.js";

const secret = "test-signing-secret";

describe("Checkout signature verification", () => {
    const orderId = "order_example";
    const paymentId = "pay_example";
    const validSignature = createHmac(
        "sha256",
        secret
    )
        .update(`${orderId}|${paymentId}`)
        .digest("hex");
    test("accepts a valid signature", () => {
        expect(
            verifyPaymentSignature(
                orderId,
                paymentId,
                validSignature,
                secret
            )
        ).toBe(true);
    });

    test("rejects a modified payment ID", () => {
        expect(
            verifyPaymentSignature(
                orderId,
                "pay_modified",
                validSignature,
                secret
            )
        ).toBe(false);
    });

    test("rejects an incorrect secret", () => {
        expect(
            verifyPaymentSignature(
                orderId,
                paymentId,
                validSignature,
                "incorrect-secret"
            )
        ).toBe(false);
    });

    test("rejects malformed signatures", () => {
        expect(
            verifyPaymentSignature(
                orderId,
                paymentId,
                "invalid",
                secret
            )
        ).toBe(false);
    });

});

describe("Webhook signature verification", () => {

    const body = Buffer.from(
        '{"event":"payment.captured"}'
    );

    const signature = createHmac(
        "sha256",
        secret
    )
        .update(body)
        .digest("hex");

    test("accepts an authentic raw request body", () => {
        expect(
            verifyWebhookSignature(
                body,
                signature,
                secret
            )
        ).toBe(true);
    });

    test("rejects changes to JSON whitespace", () => {
        expect(
            verifyWebhookSignature(
                Buffer.from(
                    '{"event": "payment.captured"}'
                ),

                signature,

                secret
            )
        ).toBe(false);
    });

    test("rejects a modified event", () => {
        expect(
            verifyWebhookSignature(
                Buffer.from(
                    '{"event":"payment.failed"}'
                ),

                signature,

                secret
            )
        ).toBe(false);
    });

});