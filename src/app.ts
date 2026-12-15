import express from "express";
import cors from "cors";
import helmet from "helmet";

import { prisma } from "./config/prisma.js";
import authRoutes from "./modules/auth/auth.routes.js";
import tenantRoutes from "./modules/tenants/tenant.routes.js";
import customerRoutes from "./modules/customers/customer.routes.js";
import planRoutes from "./modules/plans/plan.routes.js";
import invoiceRoutes from "./modules/invoices/invoice.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import webhookRoutes from "./modules/webhooks/webhook.routes.js";
import auditRoutes from "./modules/audit/audit.routes.js";
import reminderRoutes from "./modules/reminders/reminder.routes.js";
import healthRoutes from "./modules/health/health.routes.js";
import {
    errorHandler,
    notFoundHandler,
} from "./middleware/errorHandler.js";
import subscriptionRoutes from "./modules/subscriptions/subscription.routes.js";
import {
    initializeRequestContext,
} from "./middleware/requestContext.js";
import {
    requestLogger,
} from "./middleware/requestLogger.js";
import {
    apiRateLimiter,
} from "./middleware/rateLimiter.js";

import {
    corsOptions,
} from "./config/cors.js";
import { asyncHandler } from "./utils/asyncHandler.js";

const app = express();
app.disable("x-powered-by");
app.use(initializeRequestContext);
app.use(requestLogger);

app.use(helmet());
app.use("/health", healthRoutes);
app.use(
    "/api/v1/webhooks",
    webhookRoutes
);

// Browser-origin restrictions for normal APIs.

app.use(cors(corsOptions));

// Shared Redis-backed API request budget.

app.use(
    "/api/v1",

    apiRateLimiter
);

// Parse normal JSON requests.

app.use(express.json({
    limit: "1mb",
}));

// Retain your existing health endpoint here.

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tenants", tenantRoutes);
app.use("/api/v1/customers", customerRoutes);
app.use("/api/v1/plans", planRoutes);
app.use("/api/v1/subscriptions", subscriptionRoutes);
app.use("/api/v1/invoices", invoiceRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/reminders", reminderRoutes);
app.use("/api/v1/audit-logs", auditRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;