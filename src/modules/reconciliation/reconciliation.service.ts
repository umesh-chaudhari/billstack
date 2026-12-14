import { prisma } from "../../config/prisma.js";

import { env } from "../../config/env.js";

import { AppError } from "../../utils/AppError.js";

import {
    findRazorpayOrdersByReceipt,

    fetchRazorpayOrderPayments,
} from "../../integrations/razorpay/razorpay.client.js";

import {
    resolvePaymentCredentials,
} from "../payments/payment.integration.js";

import {
    applyVerifiedPayment,
} from "../payments/payment.service.js";

const MIN_ORDER_AGE_MS =
    2 * 60 * 1000;

const CLOSED_MONITORING_MS =
    7 * 24 * 60 * 60 * 1000;

const MAX_RECOVERY_ATTEMPTS = 10;

type ReconciliationResult =
    | "RECOVERED"
    | "CHECKED"
    | "NOT_FOUND"
    | "REVIEW_REQUIRED"
    | "FAILED"
    | "SKIPPED";

const claimReconciliationOrder = async () => {

    const now = new Date();

    const minimumAge = new Date(
        now.getTime() - MIN_ORDER_AGE_MS
    );

    const monitoringCutoff = new Date(
        now.getTime() - CLOSED_MONITORING_MS
    );

    return prisma.$transaction(
        async (tx) => {

            const rows = await tx.$queryRaw<
                { id: string }[]
            >`
                SELECT p."id"

                FROM "PaymentOrder" p

                JOIN "Invoice" i
                  ON i."id" = p."invoiceId"
                 AND i."tenantId" = p."tenantId"

                WHERE p."reconcileAfter" <= ${now}

                  AND p."createdAt" <= ${minimumAge}

                  AND (
                    (
                        p."status" IN ('CREATING', 'UNKNOWN')

                        AND p."updatedAt" <= ${minimumAge}

                        AND p."reconcileAttempts" <
                            ${MAX_RECOVERY_ATTEMPTS}
                    )

                    OR

                    (
                        p."status" = 'CREATED'

                        AND (
                            i."status" IN ('OPEN', 'OVERDUE')
                            OR i."dueAt" >= ${monitoringCutoff}
                        )
                    )
                  )

                ORDER BY p."reconcileAfter" ASC,
                         p."id" ASC

                LIMIT 1

                FOR UPDATE OF p SKIP LOCKED
            `;

            const row = rows[0];

            if (!row) {
                return null;
            }

            return tx.paymentOrder.update({
                where: {
                    id: row.id,
                },

                data: {
                    reconcileAfter: new Date(
                        now.getTime() +
                        5 * 60 * 1000
                    ),

                    reconcileAttempts: {
                        increment: 1,
                    },
                },

                include: {
                    integration: true,
                },
            });
        },

        {
            isolationLevel: "ReadCommitted",
        }
    );
};

export const processNextReconciliation =
    async (): Promise<ReconciliationResult | null> => {

        const order =
            await claimReconciliationOrder();

        if (!order) {
            return null;
        }

        let providerOrderId =
            order.providerOrderId;

        let recovered = false;

        try {

            const credentials =
                resolvePaymentCredentials(
                    order.integration
                );

            if (
                order.status === "UNKNOWN" ||
                order.status === "CREATING"
            ) {

                const matches =
                    await findRazorpayOrdersByReceipt(
                        credentials,
                        order.receipt
                    );

                if (matches.length === 0) {

                    const delaySeconds = Math.min(
                        60 * Math.pow(
                            2,
                            order.reconcileAttempts - 1
                        ),

                        3600
                    );

                    await prisma.paymentOrder.updateMany({
                        where: {
                            id: order.id,

                            status: {
                                in: ["CREATING", "UNKNOWN"],
                            },

                            providerOrderId: null,

                            reconcileAttempts:
                            order.reconcileAttempts,
                        },

                        data: {
                            status: "UNKNOWN",

                            reconcileError:
                                "No provider order found; manual review if attempts exhausted",

                            reconcileAfter: new Date(
                                Date.now() +
                                delaySeconds * 1000
                            ),
                        },
                    });

                    return "NOT_FOUND";
                }

                if (matches.length !== 1) {
                    throw new AppError(
                        "Ambiguous provider order match",
                        409
                    );
                }

                const providerOrder = matches[0];

                if (
                    providerOrder.amount !== order.amount ||

                    providerOrder.currency !== order.currency ||

                    providerOrder.receipt !== order.receipt
                ) {
                    throw new AppError(
                        "Reconciliation order mismatch",
                        409
                    );
                }

                const recovery =
                    await prisma.paymentOrder.updateMany({
                        where: {
                            id: order.id,

                            status: {
                                in: ["UNKNOWN", "CREATING"],
                            },

                            providerOrderId: null,

                            reconcileAttempts:
                            order.reconcileAttempts,
                        },

                        data: {
                            providerOrderId:
                            providerOrder.id,

                            status: "CREATED",

                            reconcileError: null,
                        },
                    });

                if (recovery.count === 0) {
                    return "SKIPPED";
                }

                providerOrderId =
                    providerOrder.id;

                recovered = true;
            }

            if (!providerOrderId) {
                throw new AppError(
                    "Provider order ID missing",
                    409
                );
            }

            const payments =
                await fetchRazorpayOrderPayments(
                    credentials,
                    providerOrderId
                );

            let reviewRequired = false;

            for (const payment of payments) {

                if (
                    payment.order_id !==
                    providerOrderId
                ) {
                    throw new AppError(
                        "Provider payment ownership mismatch",
                        409
                    );
                }

                // Refund processing is outside current scope.
                if (
                    ![
                        "authorized",
                        "captured",
                        "failed",
                    ].includes(payment.status)
                ) {
                    reviewRequired = true;
                    continue;
                }

                const result =
                    await applyVerifiedPayment(
                        order.tenantId,

                        order.id,

                        payment,
                        "RECONCILIATION_WORKER"
                    );

                if (
                    result.payment.allocationStatus ===
                    "REVIEW_REQUIRED"
                ) {
                    reviewRequired = true;
                }
            }

            await prisma.paymentOrder.updateMany({
                where: {
                    id: order.id,

                    reconcileAttempts:
                    order.reconcileAttempts,
                },

                data: {
                    lastReconciledAt: new Date(),

                    reconcileAfter: new Date(
                        Date.now() + 5 * 60 * 1000
                    ),

                    reconcileError: reviewRequired
                        ? "Payment requires financial review"
                        : null,
                },
            });

            if (reviewRequired) {
                return "REVIEW_REQUIRED";
            }

            return recovered
                ? "RECOVERED"
                : "CHECKED";

        } catch (error) {

            const delaySeconds = Math.min(
                60 * Math.pow(
                    2,

                    Math.min(
                        order.reconcileAttempts - 1,
                        6
                    )
                ),

                3600
            );

            await prisma.paymentOrder.updateMany({
                where: {
                    id: order.id,

                    reconcileAttempts:
                    order.reconcileAttempts,
                },

                data: {
                    reconcileError:
                        error instanceof AppError &&
                        error.statusCode < 500

                            ? error.message.slice(0, 500)

                            : "Provider reconciliation failed",

                    reconcileAfter: new Date(
                        Date.now() +
                        delaySeconds * 1000
                    ),
                },
            });

            return "FAILED";
        }
    };


export const processReconciliationBatch =
    async () => {

        const summary = {
            handled: 0,
            recovered: 0,
            checked: 0,
            notFound: 0,
            reviewRequired: 0,
            failed: 0,
            skipped: 0,
        };

        for (
            let i = 0;
            i < env.RECONCILIATION_BATCH_SIZE;
            i++
        ) {
            const result =
                await processNextReconciliation();

            if (result === null) {
                break;
            }

            summary.handled++;

            switch (result) {
                case "RECOVERED":
                    summary.recovered++;
                    break;

                case "CHECKED":
                    summary.checked++;
                    break;

                case "NOT_FOUND":
                    summary.notFound++;
                    break;

                case "REVIEW_REQUIRED":
                    summary.reviewRequired++;
                    break;

                case "FAILED":
                    summary.failed++;
                    break;

                case "SKIPPED":
                    summary.skipped++;
                    break;
            }
        }

        return summary;
    };
