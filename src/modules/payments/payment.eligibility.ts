import type {
    Invoice,
    Subscription,
} from "../../../generated/prisma/client.js";

export const isInvoiceEligibleForPayment = (
    invoice: Invoice,
    subscription: Subscription,
    now: Date
): boolean => {
    if (
        invoice.tenantId !== subscription.tenantId ||
        invoice.subscriptionId !== subscription.id
    ) {
        return false;
    }

    if (
        !["OPEN", "OVERDUE"].includes(invoice.status) ||
        invoice.amountPaid !== 0 ||
        invoice.dueAt <= now ||
        invoice.total !== subscription.amount ||
        invoice.currency !== subscription.currency
    ) {
        return false;
    }

    if (invoice.type === "INITIAL") {
        return (
            subscription.status === "PENDING" &&
            invoice.billingCycle === 0 &&
            subscription.billingCycle === 0 &&
            subscription.startedAt === null
        );
    }

    if (invoice.type === "RENEWAL") {
        return (
            subscription.status === "PAST_DUE" &&

            invoice.billingCycle ===
            subscription.billingCycle + 1 &&

            subscription.billingAnchorDay !== null &&

            subscription.currentPeriodEnd !== null &&

            subscription.graceEndsAt !== null &&

            subscription.graceEndsAt > now &&

            subscription.graceEndsAt.getTime() ===
            invoice.dueAt.getTime() &&

            invoice.periodStart !== null &&

            invoice.periodEnd !== null &&

            invoice.periodStart.getTime() ===
            subscription.currentPeriodEnd.getTime() &&

            invoice.periodEnd > now &&

            invoice.periodEnd > invoice.periodStart &&

            !subscription.cancelAtPeriodEnd
        );
    }

    return false;
};