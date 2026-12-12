import {
    Queue,
    Worker,
} from "bullmq";

import {
    createProducerConnection,

    createWorkerConnection,
} from "../config/redis.js";

type ScheduledJobConfig = {
    queueName: string;

    jobName: string;

    schedulerId: string;

    intervalMs: number;

    processor: () =>
        Promise<Record<string, unknown>>;
};

export const createScheduledJobResources = (
    config: ScheduledJobConfig
) => {

    const producerConnection =
        createProducerConnection();

    const workerConnection =
        createWorkerConnection();

    const queue = new Queue(
        config.queueName,

        {
            connection: producerConnection,
        }
    );

    const worker = new Worker(
        config.queueName,

        async (job) => {

            if (job.name !== config.jobName) {
                throw new Error(
                    `Unsupported job: ${job.name}`
                );
            }

            return await config.processor();
        },

        {
            connection: workerConnection,

            concurrency: 1,

            autorun: false,
        }
    );

    worker.on("completed", (job, result) => {

        if (
            Number(result?.generated ?? 0) > 0 ||

            Number(result?.handled ?? 0) > 0
        ) {
            console.info(
                `${config.jobName} completed`,

                {
                    jobId: job.id,
                    ...result,
                }
            );
        }
    });

    worker.on("failed", (job, error) => {
        console.error(
            `${config.jobName} failed`,

            {
                jobId: job?.id,
                errorName: error.name,
            }
        );
    });

    worker.on("error", (error) => {
        console.error(
            `${config.queueName} worker error`,

            {
                errorName: error.name,
            }
        );
    });

    const registerScheduler = async () => {

        await queue.upsertJobScheduler(
            config.schedulerId,

            {
                every: config.intervalMs,
            },

            {
                name: config.jobName,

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

    return {
        queue,

        worker,

        producerConnection,

        workerConnection,

        registerScheduler,
    };
};