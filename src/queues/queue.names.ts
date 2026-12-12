export const QUEUE_NAMES = {
    WEBHOOKS: "billstack-webhooks",
    BILLING: "billstack-billing",
    NOTIFICATIONS: "billstack-notifications",
    RECONCILIATION: "billstack-reconciliation",
} as const;

export const JOB_NAMES = {
    DRAIN_WEBHOOK_INBOX:
        "drain-webhook-inbox",

    SCAN_DUE_SUBSCRIPTIONS:
        "scan-due-subscriptions",

    GENERATE_PAYMENT_REMINDERS:
        "generate-payment-reminders",

    RECONCILE_PAYMENT_ORDERS:
        "reconcile-payment-orders",
} as const;