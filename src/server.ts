import app from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";

const server = app.listen(env.PORT, () => {
    console.log(
        `BillStack API running on port ${env.PORT}`
    );

    console.log(
        `Environment: ${env.NODE_ENV}`
    );
});

let shuttingDown = false;

const shutdown = async (signal: string) => {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    console.log(`${signal} received. Shutting down...`);

    server.close(async (serverError) => {
        try {
            await prisma.$disconnect();

            if (serverError) {
                console.error("HTTP server shutdown error:", serverError);
                process.exitCode = 1;
                return;
            }

            console.log("BillStack shut down successfully");
        } catch (error) {
            console.error("Database shutdown error:", error);
            process.exitCode = 1;
        }
    });
};

process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
    void shutdown("SIGINT");
});