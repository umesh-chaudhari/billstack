import "dotenv/config";

import IORedis from "ioredis";
import { Queue } from "bullmq";

const connection = new IORedis(
    process.env.REDIS_URL,
    {
        maxRetriesPerRequest: 1,
    }
);

connection.on("error", (error) => {
    console.error(
        "Redis connection error:",
        error.name
    );
});

const queue = new Queue(
    "billstack-webhooks",
    {
        connection,
    }
);

try {
    await queue.waitUntilReady();

    const counts = await queue.getJobCounts(
        "waiting",
        "active",
        "completed",
        "failed",
        "delayed"
    );

    console.table(counts);

    const failedJobs =
        await queue.getFailed(0, 9);

    if (failedJobs.length > 0) {
        console.table(
            failedJobs.map(job => ({
                id: job.id,
                name: job.name,
                attemptsMade: job.attemptsMade,
                reason: job.failedReason
            }))
        );
    }

} catch (error) {
    console.error(error);

    process.exitCode = 1;

} finally {
    await queue.close();

    connection.disconnect();
}