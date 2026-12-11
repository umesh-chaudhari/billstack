import { Worker } from "bullmq";

import {
    createWorkerConnection,
} from "../config/redis.js";

import {
    QUEUE_NAMES,
    JOB_NAMES,
} from "../queues/queue.names.js";

import {
    processBillingBatch,
} from "../modules/billing/billing.service.js";

export const createBillingWorker = () => {
    const connection =
        createWorkerConnection();

    const worker = new Worker(
        QUEUE_NAMES.BILLING,

        async (job) => {
            if (
                job.name !==
                JOB_NAMES.SCAN_DUE_SUBSCRIPTIONS
            ) {
                throw new Error(
                    `Unsupported billing job: ${job.name}`
                );
            }

            return await processBillingBatch();
        },

        {
            connection,

            concurrency: 1,

            autorun: false,
        }
    );

    worker.on("completed", (job, result) => {
        if (result?.handled > 0) {
            console.info(
                "Billing batch completed",
                {
                    jobId: job.id,
                    ...result,
                }
            );
        }
    });

    worker.on("failed", (job, error) => {
        console.error(
            "Billing job failed",
            {
                jobId: job?.id,

                errorName: error.name,

                message: error.message,
            }
        );
    });

    worker.on("error", (error) => {
        console.error(
            "Billing worker error",
            {
                errorName: error.name,
            }
        );
    });

    return {
        worker,
        connection,
    };
};