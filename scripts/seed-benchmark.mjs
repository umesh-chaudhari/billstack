import { readFileSync } from "node:fs";

import { randomUUID } from "node:crypto";

import { parse } from "dotenv";

Object.assign(
    process.env,

    parse(
        readFileSync(
            new URL(
                "../.env.benchmark",
                import.meta.url
            )
        )
    )
);

const expectedDatabase =
    "postgresql://billstack_test:billstack_test_password" +
    "@127.0.0.1:55432/billstack_test?schema=public";

if (
    process.env.NODE_ENV !== "test" ||

    process.env.DATABASE_URL !== expectedDatabase
) {
    throw new Error("Unsafe seed environment");
}

const { prisma } = await import(
    "../dist/src/config/prisma.js"
    );

const BASE =
    "http://127.0.0.1:3002/api/v1";

const runId =
    randomUUID().replaceAll("-", "");

const password = "BenchmarkPassword123!";

async function registerTenant(index) {

    const email =
        `benchmark-${runId}-${index}@example.com`;

    const registration = await fetch(
        `${BASE}/auth/register`,

        {
            method: "POST",

            headers: {
                "Content-Type": "application/json",
            },

            body: JSON.stringify({
                name: `Benchmark Owner ${index}`,

                email,

                password,

                organizationName:
                    `Benchmark Tenant ${runId}-${index}`,
            }),
        }
    );

    if (!registration.ok) {

        throw new Error(
            await registration.text()
        );
    }

    const user =
        await prisma.user.findUniqueOrThrow({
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
        email,

        password,

        tenantId: membership.tenantId,
    };
}

async function seed() {

    const TENANT_COUNT = 10;

    const CUSTOMERS_PER_TENANT = 10000;

    const BATCH_SIZE = 1000;

    for (
        let tenantIndex = 0;
        tenantIndex < TENANT_COUNT;
        tenantIndex++
    ) {

        const tenant =
            await registerTenant(tenantIndex);

        for (
            let offset = 0;
            offset < CUSTOMERS_PER_TENANT;
            offset += BATCH_SIZE
        ) {

            const batch = Array.from(
                {
                    length: Math.min(
                        BATCH_SIZE,
                        CUSTOMERS_PER_TENANT - offset
                    ),
                },

                (_, index) => {

                    const number =
                        offset + index;

                    return {
                        tenantId: tenant.tenantId,

                        name:
                            `Customer ${number}`,

                        email:
                            `customer-${number}@example.com`,
                    };
                }
            );

            await prisma.customer.createMany({
                data: batch,
            });

        }

        console.log({
            tenantId: tenant.tenantId,

            email: tenant.email,

            password: tenant.password,

            customers: CUSTOMERS_PER_TENANT,
        });
    }

    console.log("Benchmark seeding completed");
}

try {

    await seed();

} finally {

    await prisma.$disconnect();

}