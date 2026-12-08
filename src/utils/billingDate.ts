export const getNextBillingDate = (
    currentPeriodStart: Date,
    billingAnchorDay: number
): Date => {
    if (
        !Number.isInteger(billingAnchorDay) ||
        billingAnchorDay < 1 ||
        billingAnchorDay > 31
    ) {
        throw new RangeError("Invalid billing anchor day");
    }

    if (Number.isNaN(currentPeriodStart.getTime())) {
        throw new RangeError("Invalid billing date");
    }

    const year = currentPeriodStart.getUTCFullYear();
    const month = currentPeriodStart.getUTCMonth();

    const lastDayOfNextMonth = new Date(
        Date.UTC(year, month + 2, 0)
    ).getUTCDate();

    const nextBillingDay = Math.min(
        billingAnchorDay,
        lastDayOfNextMonth
    );

    return new Date(
        Date.UTC(
            year,
            month + 1,
            nextBillingDay,
            currentPeriodStart.getUTCHours(),
            currentPeriodStart.getUTCMinutes(),
            currentPeriodStart.getUTCSeconds(),
            currentPeriodStart.getUTCMilliseconds()
        )
    );
};

export const createInitialBillingPeriod = (
    activatedAt: Date
) => {
    const billingAnchorDay = activatedAt.getUTCDate();

    const periodEnd = getNextBillingDate(
        activatedAt,
        billingAnchorDay
    );

    return {
        billingAnchorDay,
        startedAt: activatedAt,
        currentPeriodStart: activatedAt,
        currentPeriodEnd: periodEnd,
        nextBillingAt: periodEnd,
    };
};