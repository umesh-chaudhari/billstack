import {
    beforeAll,
    afterAll,
    beforeEach,
    describe,
    test,
    expect,
    jest,
} from "@jest/globals";

import request from "supertest";

import {
    randomUUID,
    createHmac,
} from "node:crypto";

import { once } from "node:events";

let app;
let prisma;
let rateLimitRedis;

let processNextWebhook;
let processNextBillingAction;
let generatePaymentReminders;

let tenantA;
let tenantB;

let provider;

const BASE = "/api/v1";

const unique = () =>
    randomUUID().replaceAll("-", "");

const api = () => request(app);

const headers = (tenant) => ({
    Authorization: `Bearer ${tenant.token}`,

    "x-tenant-id": tenant.tenantId,
});

const assertHttp = (
    response,
    expectedStatus
) => {
    if (response.status !== expectedStatus) {
        throw new Error(
            `Expected HTTP ${expectedStatus}, ` +
            `received ${response.status}: ` +
            JSON.stringify(response.body)
        );
    }

    return response.body.data;
};

async function registerTenant(name) {

    const email =
        `${unique()}@example.com`;

    const password =
        "TestPassword123!";

    const registered = await api()
        .post(`${BASE}/auth/register`)
        .send({
            name: "Test Owner",

            email,

            password,

            organizationName: name,
        });

    assertHttp(registered, 201);

    const loggedIn = await api()
        .post(`${BASE}/auth/login`)
        .send({
            email,
            password,
        });

    const loginData =
        assertHttp(loggedIn, 200);

    const token =
        loginData?.accessToken ??
        loginData?.tokens?.accessToken;

    expect(typeof token).toBe("string");

    const user = await prisma.user.findUniqueOrThrow({
        where: {
            email,
        },
    });

    const membership =
        await prisma.membership.findFirstOrThrow({
            where: {
                userId: user.id,
                role: "OWNER",
            },
        });

    return {
        token,

        email,

        password,

        userId: user.id,

        tenantId: membership.tenantId,
    };
}

async function createCustomer(tenant) {

    const response = await api()
        .post(`${BASE}/customers`)
        .set(headers(tenant))
        .send({
            name: "Test Customer",

            email:
                `${unique()}@example.com`,
        });

    return assertHttp(response, 201);
}

async function createPendingSubscription(tenant) {

    const customer =
        await createCustomer(tenant);

    const planResponse = await api()
        .post(`${BASE}/plans`)
        .set(headers(tenant))
        .send({
            name: `Test Plan ${unique()}`,

            amount: 99900,

            currency: "INR",
        });

    const plan =
        assertHttp(planResponse, 201);

    const subscriptionResponse =
        await api()
            .post(`${BASE}/subscriptions`)
            .set(headers(tenant))
            .send({
                customerId: customer.id,

                planId: plan.id,
            });

    return assertHttp(
        subscriptionResponse,
        201
    );
}


function createMockProvider() {

    const orders = new Map();

    const payments = new Map();

    const json = (
        data,
        status = 200
    ) => new Response(
        JSON.stringify(data),

        {
            status,

            headers: {
                "Content-Type":
                    "application/json",
            },
        }
    );

    const fetchMock = jest.fn(
        async (input, init = {}) => {

            const url = new URL(input);

            const method =
                init.method ?? "GET";

            if (
                url.origin !==
                "https://api.razorpay.com"
            ) {
                throw new Error(
                    "Unexpected external HTTP request"
                );
            }

            // Create a Razorpay order.

            if (
                method === "POST" &&
                url.pathname === "/v1/orders"
            ) {

                const body =
                    JSON.parse(init.body);

                const order = {
                    id: `order_${unique()}`,

                    amount: body.amount,

                    amount_paid: 0,

                    currency: body.currency,

                    receipt: body.receipt,

                    status: "created",
                };

                orders.set(order.id, order);

                return json(order);
            }

            // Fetch an existing payment.

            if (
                method === "GET" &&

                url.pathname.startsWith(
                    "/v1/payments/"
                )
            ) {

                const id =
                    url.pathname.split("/").at(-1);

                const payment = payments.get(id);

                if (!payment) {
                    return json(
                        {
                            error: "Payment not found",
                        },
                        404
                    );
                }

                return json(payment);
            }

            throw new Error(
                `Unexpected provider operation: ` +
                `${method} ${url.pathname}`
            );
        }
    );

    return {
        orders,
        payments,
        fetchMock,
    };
}

async function createOrder(
    tenant,
    invoiceId
) {

    const response = await api()
        .post(`${BASE}/payments/orders`)
        .set(headers(tenant))
        .send({
            invoiceId,
        });

    return assertHttp(response, 200);
}

function simulateProviderPayment(
    order,
    status = "captured"
) {

    const payment = {
        id: `pay_${unique()}`,

        order_id: order.checkout.order_id,

        amount: order.checkout.amount,

        currency: order.checkout.currency,

        status,

        captured: status === "captured",

        method: "card",

        error_code: null,

        created_at:
            Math.floor(Date.now() / 1000),
    };

    provider.payments.set(
        payment.id,
        payment
    );

    return payment;
}

function verificationBody(
    order,
    payment
) {

    const orderId =
        order.checkout.order_id;

    const signature = createHmac(
        "sha256",

        process.env.RAZORPAY_KEY_SECRET
    )
        .update(
            `${orderId}|${payment.id}`
        )
        .digest("hex");

    return {
        paymentOrderId:
        order.paymentOrderId,

        razorpay_order_id:
        orderId,

        razorpay_payment_id:
        payment.id,

        razorpay_signature:
        signature,
    };
}

async function verify(
    tenant,
    order,
    payment
) {

    return api()
        .post(`${BASE}/payments/verify`)
        .set(headers(tenant))
        .send(
            verificationBody(
                order,
                payment
            )
        );
}

function createWebhook(
    payment,
    eventId = `evt_${unique()}`
) {

    const body = JSON.stringify({

        event: `payment.${payment.status}`,

        created_at:
            Math.floor(Date.now() / 1000),

        payload: {
            payment: {
                entity: payment,
            },
        },
    });

    const signature = createHmac(
        "sha256",

        process.env.RAZORPAY_WEBHOOK_SECRET
    )
        .update(body)
        .digest("hex");

    return {
        body,
        signature,
        eventId,
    };
}

function deliverWebhook(
    webhook,
    body = webhook.body
) {

    return api()
        .post(`${BASE}/webhooks/razorpay`)

        .set(
            "Content-Type",
            "application/json"
        )

        .set(
            "x-razorpay-signature",
            webhook.signature
        )

        .set(
            "x-razorpay-event-id",
            webhook.eventId
        )

        .send(body);
}


beforeAll(async () => {

    ({ prisma } = await import(
        "../../dist/src/config/prisma.js"
        ));

    ({ rateLimitRedis } = await import(
        "../../dist/src/middleware/rateLimiter.js"
        ));

    if (rateLimitRedis.status !== "ready") {

        await once(
            rateLimitRedis,
            "ready",
            {
                signal: AbortSignal.timeout(10000),
            }
        );
    }

    await rateLimitRedis.ping();

    // Import and resolve the Express application.

    const appModule = await import(
        "../../dist/src/app.js"
        );

    app = appModule.default?.default ?? appModule.default;

    if (typeof app !== "function") {
        throw new Error(
            "Failed to initialize Express application"
        );
    }

    ({ processNextWebhook } = await import(
        "../../dist/src/modules/webhooks/webhook.service.js"
        ));

    ({ processNextBillingAction } = await import(
        "../../dist/src/modules/billing/billing.service.js"
        ));

    ({ generatePaymentReminders } = await import(
        "../../dist/src/modules/reminders/reminder.service.js"
        ));

    await prisma.$queryRaw`SELECT 1`;

    tenantA = await registerTenant("FitZone Test");

    tenantB = await registerTenant("CloudDesk Test");

    await prisma.tenantPaymentIntegration.create({
        data: {
            tenantId: tenantA.tenantId,
            provider: "RAZORPAY",
            mode: "TEST",
            credentialRef: "razorpay-test-env",
            isActive: true,
        },
    });
});

beforeEach(() => {

    provider = createMockProvider();

    jest.spyOn(
        globalThis,
        "fetch"
    ).mockImplementation(
        provider.fetchMock
    );
});

afterAll(async () => {

    jest.restoreAllMocks();

    rateLimitRedis?.disconnect();

    await prisma?.$disconnect();
});

describe("Authentication", () => {

    test("rejects an incorrect password", async () => {

        const response = await api()
            .post(`${BASE}/auth/login`)
            .send({
                email: tenantA.email,

                password: "IncorrectPassword",
            });

        expect(response.status).toBe(401);
    });

    test("rejects missing access token", async () => {

        const response = await api()
            .get(`${BASE}/customers`);

        expect(response.status).toBe(401);
    });

    test("rejects a malformed access token", async () => {

        const response = await api()
            .get(`${BASE}/customers`)

            .set(
                "Authorization",
                "Bearer invalid-token"
            )

            .set(
                "x-tenant-id",
                tenantA.tenantId
            );

        expect(response.status).toBe(401);
    });

    test("returns request correlation ID", async () => {

        const response = await api()
            .get(`${BASE}/customers`)
            .set(headers(tenantA));

        expect(response.status).toBe(200);

        expect(
            response.headers["x-request-id"]
        ).toBeDefined();
    });

});

describe("Tenant isolation", () => {

    test("prevents access to an unauthorized tenant", async () => {

        const response = await api()
            .get(`${BASE}/customers`)

            .set({
                Authorization:
                    `Bearer ${tenantA.token}`,

                "x-tenant-id":
                tenantB.tenantId,
            });

        expect(response.status).toBe(403);
    });

    test("prevents cross-tenant customer access", async () => {

        const customerB =
            await createCustomer(tenantB);

        const response = await api()
            .get(
                `${BASE}/customers/${customerB.id}`
            )
            .set(headers(tenantA));

        expect(response.status).toBe(404);
    });

    test("prevents cross-tenant customer updates", async () => {

        const customerB =
            await createCustomer(tenantB);

        const response = await api()
            .patch(
                `${BASE}/customers/${customerB.id}`
            )
            .set(headers(tenantA))
            .send({
                name: "Unauthorized Update",
            });

        expect(response.status).toBe(404);

        const unchanged =
            await prisma.customer.findUniqueOrThrow({
                where: {
                    id: customerB.id,
                },
            });

        expect(unchanged.name).toBe(
            customerB.name
        );
    });

    test("does not leak another tenant's customer in list API", async () => {

        const customerA =
            await createCustomer(tenantA);

        await createCustomer(tenantB);

        const response = await api()
            .get(
                `${BASE}/customers?search=${customerA.email}`
            )
            .set(headers(tenantB));

        expect(response.status).toBe(200);

        expect(response.body.data).toEqual([]);
    });

});

describe("Role-based access control", () => {

    test("VIEWER cannot create customers or read audit logs", async () => {

        await prisma.membership.update({
            where: {
                tenantId_userId: {
                    tenantId: tenantB.tenantId,

                    userId: tenantB.userId,
                },
            },

            data: {
                role: "VIEWER",
            },
        });

        try {

            const create = await api()
                .post(`${BASE}/customers`)
                .set(headers(tenantB))
                .send({
                    name: "Unauthorized Customer",

                    email:
                        `${unique()}@example.com`,
                });

            expect(create.status).toBe(403);

            const read = await api()
                .get(`${BASE}/customers`)
                .set(headers(tenantB));

            expect(read.status).toBe(200);

            const audit = await api()
                .get(`${BASE}/audit-logs`)
                .set(headers(tenantB));

            expect(audit.status).toBe(403);

        } finally {

            await prisma.membership.update({
                where: {
                    tenantId_userId: {
                        tenantId: tenantB.tenantId,

                        userId: tenantB.userId,
                    },
                },

                data: {
                    role: "OWNER",
                },
            });
        }

    });

});


async function getSubscription(
    tenant,
    subscriptionId
) {

    return prisma.subscription.findUniqueOrThrow({
        where: {
            tenantId_id: {
                tenantId: tenant.tenantId,

                id: subscriptionId,
            },
        },
    });
}

async function getInvoice(
    tenant,
    invoiceId
) {

    return prisma.invoice.findUniqueOrThrow({
        where: {
            tenantId_id: {
                tenantId: tenant.tenantId,

                id: invoiceId,
            },
        },
    });
}

async function simulatePaidPeriodEnd(
    tenant,
    subscriptionId,
    daysAgo = 1
) {

    const DAY_MS =
        24 * 60 * 60 * 1000;

    const periodEnd = new Date(
        Date.now() - daysAgo * DAY_MS
    );

    const periodStart = new Date(periodEnd);

    const anchor =
        periodEnd.getUTCDate();

    periodStart.setUTCDate(1);

    periodStart.setUTCMonth(
        periodStart.getUTCMonth() - 1
    );

    const lastDay = new Date(
        Date.UTC(
            periodStart.getUTCFullYear(),

            periodStart.getUTCMonth() + 1,

            0
        )
    ).getUTCDate();

    periodStart.setUTCDate(
        Math.min(anchor, lastDay)
    );

    await prisma.$transaction(async (tx) => {

        const subscription =
            await tx.subscription.findUniqueOrThrow({
                where: {
                    tenantId_id: {
                        tenantId: tenant.tenantId,
                        id: subscriptionId,
                    },
                },
            });

        await tx.subscription.update({
            where: {
                tenantId_id: {
                    tenantId: tenant.tenantId,
                    id: subscriptionId,
                },
            },

            data: {
                currentPeriodStart: periodStart,

                currentPeriodEnd: periodEnd,

                nextBillingAt: periodEnd,

                billingAnchorDay: anchor,
            },
        });

        await tx.invoice.update({
            where: {
                tenantId_subscriptionId_billingCycle: {
                    tenantId: tenant.tenantId,

                    subscriptionId,

                    billingCycle:
                    subscription.billingCycle,
                },
            },

            data: {
                periodStart,

                periodEnd,
            },
        });

    });

    return periodEnd;
}

describe("Payment failure scenarios", () => {

    test("does not reactivate a cancelled subscription after capture", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const order = await createOrder(
            tenantA,
            subscription.initialInvoice.id
        );

        const cancellation =
            await api()
                .post(
                    `${BASE}/subscriptions/` +
                    `${subscription.id}/cancel`
                )
                .set(headers(tenantA))
                .send({
                    mode: "IMMEDIATE",

                    reason: "Test cancellation",
                });

        expect(cancellation.status).toBe(200);

        // Simulate a customer completing a previously
        // opened Checkout after cancellation.

        const payment =
            simulateProviderPayment(order);

        const result = await verify(
            tenantA,
            order,
            payment
        );

        expect(result.status).toBe(200);

        const savedPayment =
            await prisma.payment.findUniqueOrThrow({
                where: {
                    providerPaymentId:
                    payment.id,
                },
            });

        expect(savedPayment.status).toBe(
            "CAPTURED"
        );

        expect(
            savedPayment.allocationStatus
        ).toBe("REVIEW_REQUIRED");

        const finalSubscription =
            await getSubscription(
                tenantA,
                subscription.id
            );

        expect(
            finalSubscription.status
        ).toBe("CANCELLED");

        const finalInvoice =
            await getInvoice(
                tenantA,
                subscription.initialInvoice.id
            );

        expect(finalInvoice.status).toBe("VOID");

        expect(finalInvoice.amountPaid).toBe(0);

    });


    test("rejects an invalid Checkout signature", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const order = await createOrder(
            tenantA,
            subscription.initialInvoice.id
        );

        const payment =
            simulateProviderPayment(order);

        const body =
            verificationBody(
                order,
                payment
            );

        body.razorpay_signature =
            "0".repeat(64);

        const response = await api()
            .post(`${BASE}/payments/verify`)
            .set(headers(tenantA))
            .send(body);

        expect(response.status).toBe(400);

        expect(
            await prisma.payment.count({
                where: {
                    providerPaymentId:
                    payment.id,
                },
            })
        ).toBe(0);

        expect(
            (
                await getInvoice(
                    tenantA,
                    subscription.initialInvoice.id
                )
            ).status
        ).toBe("OPEN");

    });

});

describe("Webhook security", () => {

    test("rejects webhook without authentication headers", async () => {

        const response = await api()
            .post(`${BASE}/webhooks/razorpay`)
            .send({
                event: "payment.captured",
            });

        expect(response.status).toBe(400);
    });

    test("rejects a modified raw webhook body", async () => {

        const webhook = createWebhook({
            id: "pay_test123",

            order_id: "order_test123",

            amount: 99900,

            currency: "INR",

            status: "captured",

            captured: true,

            created_at:
                Math.floor(Date.now() / 1000),
        });

        const modifiedBody =
            webhook.body.replace(
                "99900",
                "100"
            );

        const response = await deliverWebhook(
            webhook,
            modifiedBody
        );

        expect(response.status).toBe(401);

        expect(
            await prisma.webhookEvent.count({
                where: {
                    providerEventId:
                    webhook.eventId,
                },
            })
        ).toBe(0);
    });

});

describe("Automated billing operations", () => {

    test("generates each reminder only once", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const invoiceId =
            subscription.initialInvoice.id;

        await generatePaymentReminders();

        await generatePaymentReminders();

        await generatePaymentReminders();

        const reminders =
            await prisma.paymentReminder.findMany({
                where: {
                    tenantId: tenantA.tenantId,

                    invoiceId,

                    type: "INVOICE_ISSUED",
                },
            });

        expect(reminders).toHaveLength(1);
    });

    test("cancels an abandoned initial subscription", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const invoiceId =
            subscription.initialInvoice.id;

        const DAY_MS =
            24 * 60 * 60 * 1000;

        // Simulate an expired payment deadline.

        await prisma.invoice.update({
            where: {
                tenantId_id: {
                    tenantId: tenantA.tenantId,

                    id: invoiceId,
                },
            },

            data: {
                issuedAt: new Date(
                    Date.now() - 8 * DAY_MS
                ),

                dueAt: new Date(
                    Date.now() - DAY_MS
                ),
            },
        });

        expect(
            await processNextBillingAction()
        ).toBe("INITIAL_PAYMENT_EXPIRED");

        const cancelled =
            await getSubscription(
                tenantA,
                subscription.id
            );

        expect(cancelled.status).toBe(
            "CANCELLED"
        );

        const invoice =
            await getInvoice(
                tenantA,
                invoiceId
            );

        expect(invoice.status).toBe("VOID");

    });

});

describe("Audit log integrity", () => {

    test("database rejects audit log modification", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const audit =
            await prisma.auditLog.findFirstOrThrow({
                where: {
                    tenantId: tenantA.tenantId,

                    entityId: subscription.id,

                    action: "SUBSCRIPTION_CREATED",
                },
            });

        await expect(
            prisma.auditLog.update({
                where: {
                    id: audit.id,
                },

                data: {
                    source: "UNAUTHORIZED_CHANGE",
                },
            })
        ).rejects.toThrow();

        const unchanged =
            await prisma.auditLog.findUniqueOrThrow({
                where: {
                    id: audit.id,
                },
            });

        expect(unchanged.source).toBe(
            audit.source
        );

    });

});

describe("Authentication rate limiting", () => {

    test("rejects requests after the authentication limit", async () => {

        let rateLimited = false;

        const maximumAttempts =
            Number(process.env.AUTH_RATE_LIMIT) + 1;

        for (
            let i = 0;
            i < maximumAttempts;
            i++
        ) {

            const response = await api()
                .post(`${BASE}/auth/login`)
                .send({});

            if (response.status === 429) {

                rateLimited = true;

                expect(
                    response.headers["retry-after"]
                ).toBeDefined();

                break;
            }

            expect(response.status).toBe(400);
        }

        expect(rateLimited).toBe(true);

    });

});


describe("Financial transaction atomicity", () => {

    test("rolls back payment allocation when audit insertion fails", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const invoiceId =
            subscription.initialInvoice.id;

        const order = await createOrder(
            tenantA,
            invoiceId
        );

        const payment =
            simulateProviderPayment(order);

        // Inject a temporary database failure.

        await prisma.$executeRaw`
            CREATE OR REPLACE FUNCTION test_fail_audit_insert()
            RETURNS TRIGGER AS $$
            BEGIN
                RAISE EXCEPTION 'Injected audit failure';
            END;
            $$ LANGUAGE plpgsql;
        `;

        await prisma.$executeRaw`
            CREATE TRIGGER test_audit_failure_trigger
            BEFORE INSERT ON "AuditLog"
            FOR EACH ROW
            EXECUTE FUNCTION test_fail_audit_insert();
        `;

        try {

            const response = await verify(
                tenantA,
                order,
                payment
            );

            expect(response.status).toBe(500);

            const currentInvoice =
                await getInvoice(
                    tenantA,
                    invoiceId
                );

            const currentSubscription =
                await getSubscription(
                    tenantA,
                    subscription.id
                );

            expect(currentInvoice.status)
                .toBe("OPEN");

            expect(currentInvoice.amountPaid)
                .toBe(0);

            expect(currentSubscription.status)
                .toBe("PENDING");

            const allocatedPayments =
                await prisma.payment.count({
                    where: {
                        providerPaymentId: payment.id,

                        allocationStatus: "APPLIED",
                    },
                });

            expect(allocatedPayments).toBe(0);

        } finally {

            await prisma.$executeRaw`
                DROP TRIGGER IF EXISTS
                test_audit_failure_trigger
                ON "AuditLog";
            `;

            await prisma.$executeRaw`
                DROP FUNCTION IF EXISTS
                test_fail_audit_insert();
            `;
        }

        // Retry after removing the injected failure.

        const retried = await verify(
            tenantA,
            order,
            payment
        );

        expect(retried.status).toBe(200);

        const recoveredInvoice =
            await getInvoice(
                tenantA,
                invoiceId
            );

        const recoveredSubscription =
            await getSubscription(
                tenantA,
                subscription.id
            );

        expect(recoveredInvoice.status)
            .toBe("PAID");

        expect(recoveredInvoice.amountPaid)
            .toBe(99900);

        expect(recoveredSubscription.status)
            .toBe("ACTIVE");

    });

});

describe("Duplicate financial allocation", () => {

    test("applies only one of two distinct captured payments", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const invoiceId =
            subscription.initialInvoice.id;

        const order = await createOrder(
            tenantA,
            invoiceId
        );

        const paymentA =
            simulateProviderPayment(order);

        const paymentB =
            simulateProviderPayment(order);

        expect(paymentA.id)
            .not.toBe(paymentB.id);

        const responses = await Promise.all([

            verify(tenantA, order, paymentA),

            verify(tenantA, order, paymentB),

        ]);

        for (const response of responses) {

            expect(response.status).toBe(200);
        }

        const payments =
            await prisma.payment.findMany({
                where: {
                    providerPaymentId: {
                        in: [
                            paymentA.id,
                            paymentB.id,
                        ],
                    },
                },
            });

        expect(payments).toHaveLength(2);

        const applied = payments.filter(
            payment =>
                payment.allocationStatus === "APPLIED"
        );

        const reviewRequired = payments.filter(
            payment =>
                payment.allocationStatus ===
                "REVIEW_REQUIRED"
        );

        expect(applied).toHaveLength(1);

        expect(reviewRequired).toHaveLength(1);

        const invoice = await getInvoice(
            tenantA,
            invoiceId
        );

        expect(invoice.status).toBe("PAID");

        expect(invoice.amountPaid).toBe(99900);

        const activeSubscription =
            await getSubscription(
                tenantA,
                subscription.id
            );

        expect(activeSubscription.status)
            .toBe("ACTIVE");

        expect(activeSubscription.billingCycle)
            .toBe(0);

    });

});

describe("Historical pricing consistency", () => {

    test("preserves subscription price after plan repricing", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const original = await getSubscription(
            tenantA,
            subscription.id
        );

        const response = await api()
            .post(
                `${BASE}/plans/${original.planId}/prices`
            )
            .set(headers(tenantA))
            .send({
                amount: 149900,
                currency: "INR",
            });

        expect(response.status).toBe(201);

        const unchanged =
            await getSubscription(
                tenantA,
                subscription.id
            );

        expect(unchanged.amount)
            .toBe(original.amount);

        expect(unchanged.planPriceId)
            .toBe(original.planPriceId);

        const invoice = await getInvoice(
            tenantA,
            subscription.initialInvoice.id
        );

        expect(invoice.total).toBe(99900);

    });

});

describe("Renewal grace period", () => {

    test("expires subscription after unpaid grace period", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const order = await createOrder(
            tenantA,
            subscription.initialInvoice.id
        );

        const payment =
            simulateProviderPayment(order);

        expect(
            (await verify(
                tenantA,
                order,
                payment
            )).status
        ).toBe(200);

        await simulatePaidPeriodEnd(
            tenantA,
            subscription.id,
            1
        );

        expect(
            await processNextBillingAction()
        ).toBe("RENEWAL_GENERATED");

        const renewal =
            await prisma.invoice.findFirstOrThrow({
                where: {
                    tenantId: tenantA.tenantId,

                    subscriptionId: subscription.id,

                    type: "RENEWAL",
                },
            });

        const expiredAt = new Date(
            Date.now() - 60000
        );

        await prisma.$transaction(async (tx) => {

            await tx.subscription.update({
                where: {
                    tenantId_id: {
                        tenantId: tenantA.tenantId,

                        id: subscription.id,
                    },
                },

                data: {
                    graceEndsAt: expiredAt,
                },
            });

            await tx.invoice.update({
                where: {
                    tenantId_id: {
                        tenantId: tenantA.tenantId,

                        id: renewal.id,
                    },
                },

                data: {
                    dueAt: expiredAt,
                },
            });

        });

        await processNextBillingAction();

        const expired = await getSubscription(
            tenantA,
            subscription.id
        );

        expect(expired.status).toBe("EXPIRED");

        expect(expired.nextBillingAt).toBeNull();

        expect(expired.graceEndsAt).toBeNull();

        expect(expired.endedAt).not.toBeNull();

        expect(expired.billingCycle).toBe(0);

    });

});

describe("Webhook failure recovery", () => {

    test("does not allocate payment during provider outage", async () => {

        const subscription =
            await createPendingSubscription(tenantA);

        const invoiceId =
            subscription.initialInvoice.id;

        const order = await createOrder(
            tenantA,
            invoiceId
        );

        const payment =
            simulateProviderPayment(order);

        const webhook =
            createWebhook(payment);

        const delivered =
            await deliverWebhook(webhook);

        expect(delivered.status).toBe(200);

        // Simulate temporary provider unavailability.

        jest.spyOn(globalThis, "fetch")
            .mockImplementation(async () => {

                return new Response(
                    JSON.stringify({
                        error: {
                            description:
                                "Service unavailable",
                        },
                    }),

                    {
                        status: 503,

                        headers: {
                            "Content-Type":
                                "application/json",
                        },
                    }
                );

            });

        try {

            // Depending on the worker contract,
            // this may throw or return a failure result.

            try {

                await processNextWebhook();

            } catch {

                // Financial and persisted event
                // assertions are performed below.
            }

            const invoice =
                await getInvoice(
                    tenantA,
                    invoiceId
                );

            expect(invoice.status).toBe("OPEN");

            expect(invoice.amountPaid).toBe(0);

            const currentSubscription =
                await getSubscription(
                    tenantA,
                    subscription.id
                );

            expect(currentSubscription.status)
                .toBe("PENDING");

            const event =
                await prisma.webhookEvent.findFirstOrThrow({
                    where: {
                        providerEventId:
                        webhook.eventId,
                    },
                });

            expect(event.status)
                .not.toBe("PROCESSED");

        } finally {

            jest.spyOn(globalThis, "fetch")
                .mockImplementation(
                    provider.fetchMock
                );

        }

        // Provider is available again.

        const recovered = await verify(
            tenantA,
            order,
            payment
        );

        expect(recovered.status).toBe(200);

        const paidInvoice =
            await getInvoice(
                tenantA,
                invoiceId
            );

        expect(paidInvoice.status).toBe("PAID");

        expect(paidInvoice.amountPaid).toBe(99900);

    });

});