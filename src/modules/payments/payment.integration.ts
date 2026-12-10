import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

export const getTenantPaymentIntegration = async (
    tenantId: string
) => {
    const integration =
        await prisma.tenantPaymentIntegration.findUnique({
            where: {
                tenantId_provider_mode: {
                    tenantId,
                    provider: "RAZORPAY",
                    mode: "TEST",
                },
            },
        });

    if (!integration || !integration.isActive) {
        throw new AppError(
            "Payment integration is not configured",
            409
        );
    }

    return integration;
};

export const resolvePaymentCredentials = (
    integration: {
        credentialRef: string;
        mode: string;
        provider: string;
    }
) => {
    if (
        integration.provider !== "RAZORPAY" ||
        integration.mode !== "TEST" ||
        integration.credentialRef !== "razorpay-test-env"
    ) {
        throw new AppError(
            "Unsupported payment integration",
            409
        );
    }

    return {
        keyId: env.RAZORPAY_KEY_ID,
        keySecret: env.RAZORPAY_KEY_SECRET,
    };
};