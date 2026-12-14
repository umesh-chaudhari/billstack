import { randomUUID } from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

import {
    verifyWebhookSignature,
} from "../../integrations/razorpay/razorpay.signature.js";

import {
    fetchRazorpayPayment,
} from "../../integrations/razorpay/razorpay.client.js";

import {
    resolvePaymentCredentials,
} from "../payments/payment.integration.js";

import {
    applyVerifiedPayment,
} from "../payments/payment.service.js";

import {
    webhookEnvelopeSchema,
    paymentEventSchema,
    supportedPaymentEvents,
} from "./webhook.validation.js";

const MAX_ATTEMPTS = 8;

const LOCK_TIMEOUT_MS = 2 * 60 * 1000;


export const receiveWebhook = async (
    rawBody: Buffer,
    signature: string,
    providerEventId: string
) => {
    if (!verifyWebhookSignature(
        rawBody,
        signature,
        env.RAZORPAY_WEBHOOK_SECRET
    )) {
        throw new AppError(
            "Invalid webhook signature",
            401
        );
    }

    if (
        !providerEventId ||
        providerEventId.length > 255
    ) {
        throw new AppError(
            "Invalid webhook event ID",
            400
        );
    }

    let body: unknown;

    try {
        body = JSON.parse(
            rawBody.toString("utf8")
        );
    } catch {
        throw new AppError(
            "Invalid webhook JSON",
            400
        );
    }

    const envelope =
        webhookEnvelopeSchema.parse(body);

    const supported = supportedPaymentEvents.some(
        (event) => event === envelope.event
    );

    const paymentEntity = supported
        ? paymentEventSchema.parse(body)
            .payload.payment.entity
        : null;

    const sanitizedPayload = {
        event: envelope.event,
        accountId: envelope.account_id ?? null,
        createdAt: envelope.created_at ?? null,
        payment: paymentEntity,
    };

    const result = await prisma.webhookEvent.createMany({
        data: [
            {
                provider: "RAZORPAY",

                providerEventId,

                eventType: envelope.event,

                providerOrderId:
                    paymentEntity?.order_id ?? null,

                providerPaymentId:
                    paymentEntity?.id ?? null,

                payload: sanitizedPayload,

                status:
                    supported && paymentEntity?.order_id
                        ? "PENDING"
                        : "IGNORED",

                processedAt:
                    supported && paymentEntity?.order_id
                        ? null
                        : new Date(),
            },
        ],

        skipDuplicates: true,
    });

    return {
        accepted: true,
        duplicate: result.count === 0,
    };
};

export const claimNextWebhook = async () => {
    const now = new Date();

    const expiredLock = new Date(
        now.getTime() - LOCK_TIMEOUT_MS
    );

    const lockToken = randomUUID();

    return prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<
            { id: string }[]
        >`
      SELECT "id"
      FROM "WebhookEvent"
      WHERE (
        (
          "status" IN ('PENDING', 'FAILED')
          AND "nextRetryAt" <= ${now}
        )
        OR
        (
          "status" = 'PROCESSING'
          AND "lockedAt" <= ${expiredLock}
        )
      )
      AND "attempts" < ${MAX_ATTEMPTS}

      ORDER BY "nextRetryAt" ASC, "receivedAt" ASC

      LIMIT 1

      FOR UPDATE SKIP LOCKED
    `;

        const row = rows[0];

        if (!row) {
            return null;
        }

        return tx.webhookEvent.update({
            where: {
                id: row.id,
            },

            data: {
                status: "PROCESSING",

                attempts: {
                    increment: 1,
                },

                lockedAt: now,
                lockToken,

                lastError: null,
            },
        });
    });
};

const completeWebhook = async (
    eventId: string,
    lockToken: string,
    tenantId: string,
    status: "PROCESSED" | "IGNORED" = "PROCESSED"
) => {
    return prisma.webhookEvent.updateMany({
        where: {
            id: eventId,
            status: "PROCESSING",
            lockToken,
        },

        data: {
            tenantId,
            status,

            processedAt: new Date(),

            lockedAt: null,
            lockToken: null,

            lastError: null,
        },
    });
};

const failWebhook = async (
    event: {
        id: string;
        attempts: number;
        lockToken: string;
    },

    error: unknown
) => {
    const exhausted =
        event.attempts >= MAX_ATTEMPTS;

    const delaySeconds = Math.min(
        30 * Math.pow(2, event.attempts - 1),
        3600
    );

    // Avoid persisting unexpected error objects
    // that might contain sensitive information.
    const message =
        error instanceof AppError && error.statusCode < 500
            ? error.message.slice(0, 500)
            : "Webhook processing failed";

    await prisma.webhookEvent.updateMany({
        where: {
            id: event.id,
            status: "PROCESSING",
            lockToken: event.lockToken,
        },

        data: {
            status: exhausted
                ? "DEAD_LETTER"
                : "FAILED",

            lastError: message,

            nextRetryAt: new Date(
                Date.now() + delaySeconds * 1000
            ),

            lockedAt: null,
            lockToken: null,
        },
    });
};

export const recoverExhaustedWebhooks = async () => {
    const expiredLock = new Date(
        Date.now() - LOCK_TIMEOUT_MS
    );

    return prisma.webhookEvent.updateMany({
        where: {
            attempts: {
                gte: MAX_ATTEMPTS,
            },

            OR: [
                {
                    status: {
                        in: ["PENDING", "FAILED"],
                    },
                },
                {
                    status: "PROCESSING",

                    lockedAt: {
                        lte: expiredLock,
                    },
                },
            ],
        },

        data: {
            status: "DEAD_LETTER",

            lockedAt: null,
            lockToken: null,

            lastError:
                "Maximum processing attempts exhausted",
        },
    });
};



export const processNextWebhook = async (
): Promise<boolean> => {
    const event = await claimNextWebhook();

    if (!event) {
        return false;
    }

    if (!event.lockToken) {
        throw new Error(
            "Webhook processing lock missing"
        );
    }

    const lockToken = event.lockToken;

    try {
        if (
            !event.providerOrderId ||
            !event.providerPaymentId
        ) {
            throw new AppError(
                "Webhook payment references missing",
                409
            );
        }

        const order = await prisma.paymentOrder.findUnique({
            where: {
                providerOrderId:
                event.providerOrderId,
            },

            include: {
                integration: true,
            },
        });

        if (!order) {
            throw new AppError(
                "Provider order not found locally",
                404
            );
        }

        const credentials =
            resolvePaymentCredentials(
                order.integration
            );

        const providerPayment =
            await fetchRazorpayPayment(
                credentials,
                event.providerPaymentId
            );

        if (
            providerPayment.id !==
            event.providerPaymentId ||

            providerPayment.order_id !==
            order.providerOrderId
        ) {
            throw new AppError(
                "Provider payment ownership mismatch",
                409
            );
        }

        const result = await applyVerifiedPayment(
            order.tenantId,

            order.id,

            providerPayment,

            "WEBHOOK_WORKER"
        );

        await completeWebhook(
            event.id,
            lockToken,
            order.tenantId
        );

        console.info("Webhook processed", {
            eventId: event.providerEventId,

            eventType: event.eventType,

            allocationStatus:
            result.payment.allocationStatus,
        });

    } catch (error) {
        await failWebhook(
            {
                id: event.id,
                attempts: event.attempts,
                lockToken,
            },

            error
        );

        console.error("Webhook processing failed", {
            eventId: event.providerEventId,

            attempt: event.attempts,

            errorName:
                error instanceof Error
                    ? error.name
                    : "UnknownError",
        });
    }

    return true;
};