import { prisma } from "./config/prisma.js";

import {
    createWebhookQueue,
    registerWebhookScheduler,
} from "./queues/webhook.queue.js";

import {
    createBillingQueue,
    registerBillingScheduler,
} from "./queues/billing.queue.js";

import {
    createWebhookBullWorker,
} from "./workers/webhook.bull.worker.js";

import {
    createBillingWorker,
} from "./workers/billing.worker.js";

import { env } from "./config/env.js";

import {
    createScheduledJobResources,
} from "./queues/scheduled.queue.js";

import {
    QUEUE_NAMES,
    JOB_NAMES,
} from "./queues/queue.names.js";

import {
    generatePaymentReminders,
} from "./modules/reminders/reminder.service.js";

import {
    processReconciliationBatch,
} from "./modules/reconciliation/reconciliation.service.js";

const webhookQueueResources =
    createWebhookQueue();

const billingQueueResources =
    createBillingQueue();

const webhookWorkerResources =
    createWebhookBullWorker();

const billingWorkerResources =
    createBillingWorker();

const reminderResources =
    createScheduledJobResources({
        queueName:
        QUEUE_NAMES.NOTIFICATIONS,

        jobName:
        JOB_NAMES.GENERATE_PAYMENT_REMINDERS,

        schedulerId:
            "payment-reminder-scheduler",

        intervalMs: 60000,

        processor:
        generatePaymentReminders,
    });

const reconciliationResources =
    createScheduledJobResources({

        queueName:
        QUEUE_NAMES.RECONCILIATION,

        jobName:
        JOB_NAMES.RECONCILE_PAYMENT_ORDERS,

        schedulerId:
            "payment-reconciliation-scheduler",

        intervalMs:
        env.RECONCILIATION_INTERVAL_MS,

        processor:
        processReconciliationBatch,
    });

const queues = [
    webhookQueueResources.queue,
    billingQueueResources.queue,
    reminderResources.queue,
    reconciliationResources.queue,
];

const workers = [
    webhookWorkerResources.worker,
    billingWorkerResources.worker,
    reminderResources.worker,
    reconciliationResources.worker,
];

const connections = [
    webhookQueueResources.connection,
    billingQueueResources.connection,
    webhookWorkerResources.connection,
    billingWorkerResources.connection,
    reminderResources.producerConnection,
    reminderResources.workerConnection,
    reconciliationResources.producerConnection,
    reconciliationResources.workerConnection,
];
for (const connection of connections) {
    connection.on("error", (error) => {
        console.error(
            "Redis connection error",
            {
                errorName: error.name,
            }
        );
    });
}

for (const queue of queues) {
    queue.on("error", (error) => {
        console.error(
            "Queue error",
            {
                queue: queue.name,
                errorName: error.name,
            }
        );
    });
}

let shuttingDown = false;

const shutdown = async (
    signal: string
) => {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    console.info(
        `${signal}: stopping background workers`
    );

    const workerResults =
        await Promise.allSettled(
            workers.map(
                worker => worker.close()
            )
        );

    const queueResults =
        await Promise.allSettled(
            queues.map(
                queue => queue.close()
            )
        );

    for (const connection of connections) {
        connection.disconnect();
    }

    await prisma.$disconnect();

    const failed = [
        ...workerResults,
        ...queueResults,
    ].some(
        result => result.status === "rejected"
    );

    if (failed) {
        process.exitCode = 1;

        console.error(
            "Some background resources failed to close"
        );
    }

    console.info(
        "Background workers stopped"
    );
};

const requestShutdown = (
    signal: string
) => {
    void shutdown(signal).catch((error) => {
        console.error(
            "Shutdown failed",
            error
        );

        process.exitCode = 1;
    });
};

process.on("SIGTERM", () => {
    requestShutdown("SIGTERM");
});

process.on("SIGINT", () => {
    requestShutdown("SIGINT");
});

const bootstrap = async () => {
    await prisma.$queryRaw`SELECT 1`;

    await Promise.all(
        queues.map(
            queue => queue.waitUntilReady()
        )
    );

    await Promise.all(
        workers.map(
            worker => worker.waitUntilReady()
        )
    );

    if (shuttingDown) {
        return;
    }

    await registerWebhookScheduler(
        webhookQueueResources.queue
    );

    await registerBillingScheduler(
        billingQueueResources.queue
    );
    await reminderResources.registerScheduler();

    await reconciliationResources.registerScheduler();

    console.info(
        "Payment reminder scheduler registered"
    );

    console.info(
        "Payment reconciliation scheduler registered"
    );

    if (shuttingDown) {
        return;
    }

    console.info(
        "BillStack background workers running"
    );

    console.info(
        "Webhook inbox scheduler registered"
    );

    console.info(
        "Monthly billing scheduler registered"
    );
    await Promise.all(
        workers.map(
            worker => worker.run()
        )
    );
};

void bootstrap().catch(async (error) => {
    if (shuttingDown) {
        return;
    }

    console.error(
        "Worker startup or execution failed",
        error
    );

    process.exitCode = 1;

    await shutdown("WORKER_FAILURE")
        .catch(console.error);
});