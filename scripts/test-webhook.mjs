import "dotenv/config";

import { createHmac } from "node:crypto";

const orderId = process.argv[2];
const paymentId = process.argv[3];

const eventId =
    process.argv[4] || "evt_billstack_test_001";

const secret =
    process.env.RAZORPAY_WEBHOOK_SECRET;

if (!orderId || !paymentId || !secret) {
    console.error(
        "Usage: node scripts/test-webhook.mjs " +
        "ORDER_ID PAYMENT_ID EVENT_ID"
    );

    process.exit(1);
}

const body = JSON.stringify({
    entity: "event",

    event: "payment.captured",

    created_at: Math.floor(Date.now() / 1000),

    payload: {
        payment: {
            entity: {
                id: paymentId,

                order_id: orderId,

                amount: 99900,

                currency: "INR",

                status: "captured",

                captured: true,

                created_at:
                    Math.floor(Date.now() / 1000),
            },
        },
    },
});

const signature = createHmac(
    "sha256",
    secret
)
    .update(body)
    .digest("hex");

const response = await fetch(
    "http://localhost:3000/api/v1/webhooks/razorpay",
    {
        method: "POST",

        headers: {
            "Content-Type": "application/json",

            "x-razorpay-signature": signature,

            "x-razorpay-event-id": eventId,
        },

        body,
    }
);

console.log(
    "HTTP status:",
    response.status
);

console.log(
    await response.json()
);