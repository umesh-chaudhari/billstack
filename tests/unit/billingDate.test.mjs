import {
    describe,
    test,
    expect,
} from "@jest/globals";

import {
    getNextBillingDate,
    createInitialBillingPeriod,
} from "../../dist/src/utils/billingDate.js";

describe("Monthly billing dates", () => {

    test("advances a normal date by one month", () => {
        const current = new Date(
            "2027-01-15T10:00:00.000Z"
        );

        const next = getNextBillingDate(
            current,
            15
        );

        expect(next.toISOString()).toBe(
            "2027-02-15T10:00:00.000Z"
        );
    });

    test("handles February in a non-leap year", () => {
        const current = new Date(
            "2027-01-31T10:00:00.000Z"
        );

        const next = getNextBillingDate(
            current,
            31
        );

        expect(next.toISOString()).toBe(
            "2027-02-28T10:00:00.000Z"
        );
    });

    test("handles February in a leap year", () => {
        const current = new Date(
            "2028-01-31T10:00:00.000Z"
        );

        const next = getNextBillingDate(
            current,
            31
        );

        expect(next.toISOString()).toBe(
            "2028-02-29T10:00:00.000Z"
        );
    });

    test("restores the original monthly anchor", () => {
        const current = new Date(
            "2027-02-28T10:00:00.000Z"
        );

        const next = getNextBillingDate(
            current,
            31
        );

        expect(next.toISOString()).toBe(
            "2027-03-31T10:00:00.000Z"
        );
    });

    test("handles December to January rollover", () => {
        const current = new Date(
            "2026-12-31T10:00:00.000Z"
        );

        const next = getNextBillingDate(
            current,
            31
        );

        expect(next.toISOString()).toBe(
            "2027-01-31T10:00:00.000Z"
        );
    });

    test("creates the first paid billing period", () => {
        const paidAt = new Date(
            "2027-01-31T10:00:00.000Z"
        );

        const result =
            createInitialBillingPeriod(paidAt);

        expect(result.startedAt).toEqual(paidAt);

        expect(result.billingAnchorDay).toBe(31);

        expect(
            result.currentPeriodStart
        ).toEqual(paidAt);

        expect(
            result.currentPeriodEnd.toISOString()
        ).toBe(
            "2027-02-28T10:00:00.000Z"
        );

        expect(result.nextBillingAt).toEqual(
            result.currentPeriodEnd
        );
    });

});