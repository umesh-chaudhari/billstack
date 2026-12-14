import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
    NODE_ENV: z
        .enum(["development", "production", "test"])
        .default("development"),

    PORT: z.coerce.number().int().positive().default(3000),

    DATABASE_URL: z.string().min(1),

    JWT_ACCESS_SECRET: z.string().min(32),
    RAZORPAY_KEY_ID: z.string().startsWith("rzp_test_"),

    RAZORPAY_KEY_SECRET: z.string().min(1),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(32),
    REDIS_URL: z.url(),

    WEBHOOK_WORKER_CONCURRENCY: z.coerce
        .number()
        .int()
        .min(1)
        .max(50)
        .default(5),
    BILLING_SCAN_INTERVAL_MS: z.coerce
        .number()
        .int()
        .min(1000)
        .max(3600000)
        .default(30000),

    BILLING_GRACE_PERIOD_DAYS: z.coerce
        .number()
        .int()
        .min(1)
        .max(14)
        .default(7),

    BILLING_BATCH_SIZE: z.coerce
        .number()
        .int()
        .min(1)
        .max(200)
        .default(50),
    RECONCILIATION_INTERVAL_MS: z.coerce
        .number()
        .int()
        .min(10000)
        .max(3600000)
        .default(60000),

    RECONCILIATION_BATCH_SIZE: z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .default(20),
    API_RATE_LIMIT: z.coerce.number()
        .int()
        .positive()
        .default(300),

    AUTH_RATE_LIMIT: z.coerce.number()
        .int()
        .positive()
        .default(10),

    PAYMENT_RATE_LIMIT: z.coerce.number()
        .int()
        .positive()
        .default(30),

    CORS_ALLOWED_ORIGINS: z.string()
        .default(
            "http://localhost:5500,http://127.0.0.1:5500"
        ),
});

export const env = envSchema.parse(process.env);