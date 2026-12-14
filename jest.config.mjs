export default {
    testEnvironment: "node",
    roots: [
        "<rootDir>/tests",
    ],
    testMatch: [
        "**/*.test.mjs",
    ],
    transform: {},
    setupFiles: [
        "<rootDir>/tests/setup-env.mjs",
    ],
    clearMocks: true,
    restoreMocks: true,
    testTimeout: 30000,
    verbose: true,
    coverageDirectory: "coverage",
    coverageProvider: "v8",
};