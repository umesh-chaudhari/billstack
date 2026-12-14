import { readFileSync } from "node:fs";

import { spawnSync } from "node:child_process";

import { parse } from "dotenv";

const mode = process.argv[2] ?? "all";

if (!["unit", "integration", "all"].includes(mode)) {
    throw new Error("Invalid test mode");
}

const testEnv = parse(
    readFileSync(
        new URL("../.env.test", import.meta.url)
    )
);

const env = {
    ...process.env,
    ...testEnv,
    NODE_ENV: "test",
};

const expectedDatabase =
    "postgresql://billstack_test:billstack_test_password" +
    "@127.0.0.1:55432/billstack_test?schema=public";

if (
    env.DATABASE_URL !== expectedDatabase ||

    env.REDIS_URL !== "redis://127.0.0.1:56379" ||

    env.RAZORPAY_KEY_ID !== "rzp_test_mock_key"
) {
    throw new Error("Unsafe test environment");
}

function run(command, args) {
    const result = spawnSync(
        command,
        args,
        {
            env,
            stdio: "inherit",
        }
    );

    if (result.error) {
        throw result.error;
    }

    if (result.status !== 0) {
        process.exit(result.status ?? 1);
    }
}

// Generate Prisma client.
run("npm", [
    "exec",
    "--",
    "prisma",
    "generate",
]);

// Apply existing migrations to the test database.
if (mode !== "unit") {
    run("npm", [
        "exec",
        "--",
        "prisma",
        "migrate",
        "deploy",
    ]);
}

// Compile the application.
run("npm", ["run", "build"]);

const jestArgs = [
    "--experimental-vm-modules",

    "node_modules/jest/bin/jest.js",

    "--runInBand",
];

if (mode !== "all") {
    jestArgs.push(
        `--testPathPatterns=tests/${mode}`
    );
}

jestArgs.push(
    ...process.argv.slice(3)
);

run(process.execPath, jestArgs);