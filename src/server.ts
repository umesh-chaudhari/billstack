import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import {
    startWebhookWorker,
    stopWebhookWorker,
} from "./workers/webhook.worker.js";

const server = app.listen(env.PORT, () => {
    console.log(
        `BillStack API running on port ${env.PORT}`
    );

    console.log(
        `Environment: ${env.NODE_ENV}`
    );

    startWebhookWorker();
});

let shuttingDown = false;

const shutdown = async (signal: string) => {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    console.log(
        `${signal} received. Shutting down...`
    );

    // Stop accepting new HTTP requests.
    const httpClosed = new Promise<void>(
        (resolve, reject) => {
            server.close((error) => {
                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            });
        }
    );

    try {
        await Promise.all([
            httpClosed,
            stopWebhookWorker(),
        ]);

        await prisma.$disconnect();

        console.log(
            "BillStack shut down successfully"
        );

    } catch (error) {
        console.error("Shutdown failed", error);

        process.exitCode = 1;
    }
};

process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
    void shutdown("SIGINT");
});