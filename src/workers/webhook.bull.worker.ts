import { Worker } from "bullmq";

import { env } from "../config/env.js";

import {
    createWorkerConnection,
} from "../config/redis.js";

import {
    QUEUE_NAMES,
    JOB_NAMES,
} from "../queues/queue.names.js";

import {
    processNextWebhook,
    recoverExhaustedWebhooks,
} from "../modules/webhooks/webhook.service.js";

const BATCH_SIZE = 10;

export const createWebhookBullWorker = () => {
    const connection = createWorkerConnection();

    const worker = new Worker(
        QUEUE_NAMES.WEBHOOKS,

        async (job) => {
            if (
                job.name !==
                JOB_NAMES.DRAIN_WEBHOOK_INBOX
            ) {
                throw new Error(
                    `Unsupported job: ${job.name}`
                );
            }

            await recoverExhaustedWebhooks();

            let handled = 0;

            for (let i = 0; i < BATCH_SIZE; i++) {
                const claimed =
                    await processNextWebhook();

                if (!claimed) {
                    break;
                }

                handled++;
            }

            return {
                handled,
            };
        },

        {
            connection,

            concurrency:
            env.WEBHOOK_WORKER_CONCURRENCY,

            autorun: false,
        }
    );

    worker.on("completed", (job, result) => {
        if (result?.handled > 0) {
            console.info(
                "Webhook inbox job completed",
                {
                    jobId: job.id,
                    handled: result.handled,
                }
            );
        }
    });

    worker.on("failed", (job, error) => {
        console.error(
            "Webhook inbox job failed",
            {
                jobId: job?.id,
                errorName: error.name,
            }
        );
    });

    worker.on("error", (error) => {
        console.error(
            "Webhook worker error",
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