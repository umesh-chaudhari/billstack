import autocannon from "autocannon";
import dotenv from "dotenv";
import {
    mkdirSync,
    writeFileSync,
} from "node:fs";

const BASE =
    "http://127.0.0.1:3002/api/v1";


//test credentials

const email = "benchmark-63488ada50c2413989c85bf4d77e2c1f-9@example.com"
const password = 'BenchmarkPassword123'
const tenantId = "cmxn5kvym000sqvrwbx9k9u3i"
if (!email || !password || !tenantId) {

    throw new Error(
        "Missing benchmark credentials"
    );
}

const scenario =
    process.argv[2] ?? "customers";

const connections =
    Number(process.argv[3] ?? 10);

const duration =
    Number(process.argv[4] ?? 30);

if (
    !Number.isInteger(connections) ||
    connections < 1 ||
    !Number.isInteger(duration) ||
    duration < 1
) {

    throw new Error(
        "Invalid benchmark configuration"
    );
}

const endpoints = {

    customers:
        "/customers?page=1&limit=20",

    deepPagination:
        "/customers?page=400&limit=20",

    search:
        "/customers?search=Customer%2099&page=1&limit=20",

    plans:
        "/plans?page=1&limit=20",

};

if (!Object.hasOwn(endpoints, scenario)) {

    throw new Error("Unknown scenario");
}

const login = await fetch(
    `${BASE}/auth/login`,

    {
        method: "POST",

        headers: {
            "Content-Type": "application/json",
        },

        body: JSON.stringify({
            email,
            password,
        }),
    }
);

if (!login.ok) {

    throw new Error(
        await login.text()
    );
}

const body = await login.json();

const token =
    body.data?.accessToken ??
    body.data?.tokens?.accessToken;

if (!token) {

    throw new Error(
        "Access token not returned"
    );
}

const headers = {

    Authorization:
        `Bearer ${token}`,

    "x-tenant-id":
    tenantId,

};

const url =
    `${BASE}${endpoints[scenario]}`;

const preflight = await fetch(
    url,
    { headers }
);

if (!preflight.ok) {

    throw new Error(
        `Preflight failed: ${preflight.status}`
    );
}

console.log({
    scenario,
    connections,
    duration,
    url,
});

// Warm up the application.

await autocannon({
    url,
    headers,
    connections,
    duration: 5,
    pipelining: 1,
});

// Execute measured benchmark.

const result = await autocannon({
    url,
    headers,
    connections,
    duration,
    pipelining: 1,
    timeout: 10,
});

const summary = {

    scenario,

    connections,

    duration,

    totalRequests:
    result.requests.total,

    requestsPerSecond:
    result.requests.average,

    averageLatencyMs:
    result.latency.average,

    p50LatencyMs:
    result.latency.p50,

    p99LatencyMs:
    result.latency.p99,

    maximumLatencyMs:
    result.latency.max,

    non2xx:
    result.non2xx,

    errors:
    result.errors,

    timeouts:
    result.timeouts,

};

console.table(summary);

mkdirSync(
    "benchmark-results",
    { recursive: true }
);

const timestamp =
    new Date()
        .toISOString()
        .replaceAll(":", "-");

writeFileSync(

    `benchmark-results/${scenario}-${connections}-${timestamp}.json`,

    JSON.stringify(
        {
            summary,
            raw: result,
        },

        null,
        2
    )
);

if (
    result.non2xx > 0 ||

    result.errors > 0 ||

    result.timeouts > 0
) {

    process.exitCode = 1;
}