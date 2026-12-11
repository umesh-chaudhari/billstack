import { Queue } from "bullmq";

import { env } from "../config/env.js";

import {
    createProducerConnection,
} from "../config/redis.js";

import {
    QUEUE_NAMES,
    JOB_NAMES,
} from "./queue.names.js";

export const createBillingQueue = () => {
    const connection =
        createProducerConnection();

    const queue = new Queue(
        QUEUE_NAMES.BILLING,

        {
            connection,

            defaultJobOptions: {
                attempts: 3,

                backoff: {
                    type: "exponential",
                    delay: 5000,
                },

                removeOnComplete: {
                    age: 86400,
                    count: 1000,
                },

                removeOnFail: {
                    age: 604800,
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

export const registerBillingScheduler =
    async (queue: Queue) => {

        await queue.upsertJobScheduler(
            "monthly-billing-scheduler",

            {
                every:
                env.BILLING_SCAN_INTERVAL_MS,
            },

            {
                name:
                JOB_NAMES.SCAN_DUE_SUBSCRIPTIONS,

                data: {},

                opts: {
                    attempts: 3,

                    backoff: {
                        type: "exponential",
                        delay: 5000,
                    },

                    removeOnComplete: {
                        age: 86400,
                        count: 1000,
                    },

                    removeOnFail: {
                        age: 604800,
                        count: 1000,
                    },
                },
            }
        );
    };