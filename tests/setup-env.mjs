const expectedDatabase =
    "postgresql://billstack_test:billstack_test_password" +
    "@127.0.0.1:55432/billstack_test?schema=public";

const expectedRedis =
    "redis://127.0.0.1:56379";

if (
    process.env.NODE_ENV !== "test" ||

    process.env.DATABASE_URL !== expectedDatabase ||

    process.env.REDIS_URL !== expectedRedis ||

    process.env.RAZORPAY_KEY_ID !== "rzp_test_mock_key"
) {
    throw new Error(
        "Unsafe test configuration. " +
        "Refusing to run automated tests."
    );
}