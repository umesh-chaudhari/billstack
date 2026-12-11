import { Queue } from "bullmq";

import {
    createProducerConnection,
} from "../config/redis.js";

import {
    QUEUE_NAMES,
    JOB_NAMES,
} from "./queue.names.js";

export const createWebhookQueue = () => {
    const connection = createProducerConnection();

    const queue = new Queue(
        QUEUE_NAMES.WEBHOOKS,
        {
            connection,

            defaultJobOptions: {
                attempts: 3,

                backoff: {
                    type: "exponential",
                    delay: 5000,
                },

                removeOnComplete: {
                    age: 3600,
                    count: 1000,
                },

                removeOnFail: {
                    age: 86400,
                    count: 1000,
                },
            },
        }
    );

    return {
        queue,
        connection,
    };
};

export const registerWebhookScheduler = async (
    queue: Queue
) => {
    await queue.upsertJobScheduler(
        "webhook-inbox-scheduler",

        {
            every: 2000,
        },

        {
            name: JOB_NAMES.DRAIN_WEBHOOK_INBOX,

            data: {},

            opts: {
                attempts: 3,

                backoff: {
                    type: "exponential",
                    delay: 5000,
                },

                removeOnComplete: {
                    age: 3600,
                    count: 1000,
                },

                removeOnFail: {
                    age: 86400,
                    count: 1000,
                },
            },
        }
    );
};