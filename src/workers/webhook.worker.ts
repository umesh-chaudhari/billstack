import {
    processNextWebhook,
    recoverExhaustedWebhooks,
} from "../modules/webhooks/webhook.service.js";

const POLL_INTERVAL_MS = 2000;

const BATCH_SIZE = 10;

let running = false;

let timer: ReturnType<typeof setTimeout> | null = null;

let activeTick: Promise<void> | null = null;

const tick = async (): Promise<void> => {
    try {
        await recoverExhaustedWebhooks();

        for (
            let i = 0;
            i < BATCH_SIZE && running;
            i++
        ) {
            const processed =
                await processNextWebhook();

            if (!processed) {
                break;
            }
        }

    } catch (error) {
        console.error("Webhook worker error", {
            errorName:
                error instanceof Error
                    ? error.name
                    : "UnknownError",
        });
    }
};

const schedule = (
    delay = POLL_INTERVAL_MS
) => {
    if (!running) {
        return;
    }

    timer = setTimeout(() => {
        timer = null;

        if (!running) {
            return;
        }

        activeTick = tick().finally(() => {
            activeTick = null;

            if (running) {
                schedule();
            }
        });

    }, delay);
};

export const startWebhookWorker = () => {
    if (running) {
        return;
    }

    running = true;

    console.info(
        "Webhook worker started"
    );

    schedule(0);
};

export const stopWebhookWorker = async () => {
    running = false;

    if (timer) {
        clearTimeout(timer);
        timer = null;
    }

    if (activeTick) {
        await activeTick;
    }

    console.info(
        "Webhook worker stopped"
    );
};