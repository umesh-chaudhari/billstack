import { readFileSync } from "node:fs";

import { parse } from "dotenv";

const config = parse(
    readFileSync(
        new URL(
            "../.env.benchmark",
            import.meta.url
        )
    )
);

Object.assign(process.env, config);

const expectedDatabase =
    "postgresql://billstack_test:billstack_test_password" +
    "@127.0.0.1:55432/billstack_test?schema=public";

if (
    process.env.NODE_ENV !== "test" ||

    process.env.DATABASE_URL !== expectedDatabase ||

    process.env.REDIS_URL !==
    "redis://127.0.0.1:56379" ||

    process.env.RAZORPAY_KEY_ID !==
    "rzp_test_mock_key"
) {
    throw new Error(
        "Unsafe benchmark environment"
    );
}

const { prisma } = await import(
    "../dist/src/config/prisma.js"
    );

const { rateLimitRedis } = await import(
    "../dist/src/middleware/rateLimiter.js"
    );

await prisma.$queryRaw`SELECT 1`;

await rateLimitRedis.ping();
let app;
const appModule = await import(
    "../dist/src/app.js"
    );

app = appModule.default?.default ?? appModule.default;

const port = 3002;

const server = app.listen(
    port,

    "127.0.0.1",

    () => {

        console.log(
            `Benchmark server running on port ${port}`
        );
    }
);

async function shutdown() {

    server.close(async () => {

        rateLimitRedis.disconnect();

        await prisma.$disconnect();

        process.exit(0);

    });
}

process.once("SIGINT", shutdown);

process.once("SIGTERM", shutdown);