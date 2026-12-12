import { prisma } from "../../config/prisma.js";

import {
    isInvoiceEligibleForPayment,
} from "../payments/payment.eligibility.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const generatePaymentReminders = async () => {
    const now = new Date();

    const oneDayAhead = new Date(
        now.getTime() + DAY_MS
    );

    const threeDaysAhead = new Date(
        now.getTime() + 3 * DAY_MS
    );

    const candidates = await prisma.$queryRaw<
        {
            id: string;
            tenantId: string;
            subscriptionId: string;
        }[]
    >`
        SELECT
            i."id",
            i."tenantId",
            i."subscriptionId"

        FROM "Invoice" i

        JOIN "Subscription" s
          ON s."id" = i."subscriptionId"
         AND s."tenantId" = i."tenantId"

        WHERE i."status" IN ('OPEN', 'OVERDUE')

          AND i."dueAt" > ${now}

          AND i."amountPaid" = 0

          AND (
              (
                  i."type" = 'INITIAL'
                  AND s."status" = 'PENDING'
              )
              OR
              (
                  i."type" = 'RENEWAL'
                  AND s."status" = 'PAST_DUE'
              )
          )

          AND NOT EXISTS (
              SELECT 1
              FROM "PaymentReminder" r

              WHERE r."tenantId" = i."tenantId"
                AND r."invoiceId" = i."id"

                AND r."type"::text = CASE
                    WHEN i."dueAt" <= ${oneDayAhead}
                        THEN 'FINAL_REMINDER'
                    WHEN i."dueAt" <= ${threeDaysAhead}
                        THEN 'PAYMENT_DUE_SOON'
                    ELSE 'INVOICE_ISSUED'
                END
          )

        ORDER BY i."dueAt" ASC, i."id" ASC

        LIMIT 100
    `;

    let generated = 0;

    for (const candidate of candidates) {

        const result = await prisma.$transaction(
            async (tx) => {

                const locked =
                    await tx.$queryRaw<{ id: string }[]>`
                    SELECT "id"
                    FROM "Subscription"
                    WHERE "id" = ${candidate.subscriptionId}
                      AND "tenantId" = ${candidate.tenantId}
                    FOR UPDATE SKIP LOCKED
                `;

                if (locked.length === 0) {
                    return 0;
                }

                const invoice =
                    await tx.invoice.findUnique({
                        where: {
                            tenantId_id: {
                                tenantId: candidate.tenantId,
                                id: candidate.id,
                            },
                        },

                        include: {
                            subscription: true,
                        },
                    });

                const currentTime = new Date();

                if (
                    !invoice ||
                    !isInvoiceEligibleForPayment(
                        invoice,
                        invoice.subscription,
                        currentTime
                    )
                ) {
                    return 0;
                }

                const remaining =
                    invoice.dueAt.getTime() -
                    currentTime.getTime();

                const type =
                    remaining <= DAY_MS
                        ? "FINAL_REMINDER"
                        : remaining <= 3 * DAY_MS
                            ? "PAYMENT_DUE_SOON"
                            : "INVOICE_ISSUED";

                const inserted =
                    await tx.paymentReminder.createMany({
                        data: [{
                            tenantId: invoice.tenantId,
                            invoiceId: invoice.id,
                            type,
                        }],

                        skipDuplicates: true,
                    });

                return inserted.count;
            }
        );

        generated += result;
    }

    return {
        scanned: candidates.length,
        generated,
    };
};

export const listPaymentReminders = async (
    tenantId: string,
    page: number,
    limit: number
) => {
    const where = {
        tenantId,
    };

    const [reminders, total] =
        await prisma.$transaction(
            [
                prisma.paymentReminder.findMany({
                    where,

                    skip: (page - 1) * limit,

                    take: limit,

                    orderBy: [
                        { createdAt: "desc" },
                        { id: "desc" },
                    ],

                    include: {
                        invoice: {
                            select: {
                                invoiceNumber: true,
                                customerName: true,
                                total: true,
                                currency: true,
                                status: true,
                                dueAt: true,
                            },
                        },
                    },
                }),

                prisma.paymentReminder.count({
                    where,
                }),
            ],

            {
                isolationLevel: "RepeatableRead",
            }
        );

    return {
        reminders,

        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};