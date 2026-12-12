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
import reminderRoutes from
        "./modules/reminders/reminder.routes.js";
import {
    errorHandler,
    notFoundHandler,
} from "./middleware/errorHandler.js";
import subscriptionRoutes from "./modules/subscriptions/subscription.routes.js";
import { asyncHandler } from "./utils/asyncHandler.js";

const app = express();

app.use(helmet());

app.use(cors());

app.use("/api/v1/webhooks", webhookRoutes);

app.use(express.json({ limit: "1mb" }));

app.get("/health", async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
        success: true,
        message: "BillStack API is healthy",
        database: "connected",
    });
});

// API routes

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tenants", tenantRoutes);
app.use("/api/v1/customers", customerRoutes);
app.use("/api/v1/plans", planRoutes);
app.use("/api/v1/subscriptions", subscriptionRoutes);
app.use("/api/v1/invoices", invoiceRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use(
    "/api/v1/reminders",
    reminderRoutes
);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;