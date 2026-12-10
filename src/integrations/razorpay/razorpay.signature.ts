import {
    createHmac,
    timingSafeEqual,
} from "node:crypto";

export const verifyPaymentSignature = (
    orderId: string,
    paymentId: string,
    signature: string,
    secret: string
): boolean => {
    if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
        return false;
    }

    const payload = `${orderId}|${paymentId}`;

    const expectedSignature = createHmac(
        "sha256",
        secret
    )
        .update(payload)
        .digest();

    const receivedSignature = Buffer.from(
        signature,
        "hex"
    );

    return timingSafeEqual(
        expectedSignature,
        receivedSignature
    );
};

export const verifyWebhookSignature = (
    rawBody: Buffer,
    signature: string,
    webhookSecret: string
): boolean => {
    if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
        return false;
    }

    const expectedSignature = createHmac(
        "sha256",
        webhookSecret
    )
        .update(rawBody)
        .digest();

    const receivedSignature = Buffer.from(
        signature,
        "hex"
    );

    return timingSafeEqual(
        expectedSignature,
        receivedSignature
    );
};