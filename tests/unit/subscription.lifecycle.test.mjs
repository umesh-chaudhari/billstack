import {
    describe,
    test,
    expect,
} from "@jest/globals";

import {
    canTransition,
    assertTransition,
} from "../../dist/src/modules/subscriptions/subscription.lifecycle.js";

describe("Subscription lifecycle", () => {

    test.each([
        ["PENDING", "ACTIVE"],
        ["PENDING", "CANCELLED"],

        ["ACTIVE", "PAST_DUE"],
        ["ACTIVE", "CANCELLED"],

        ["PAST_DUE", "ACTIVE"],
        ["PAST_DUE", "CANCELLED"],
        ["PAST_DUE", "EXPIRED"],
    ])(
        "allows %s -> %s",
        (current, next) => {
            expect(
                canTransition(current, next)
            ).toBe(true);
        }
    );

    test.each([
        ["PENDING", "EXPIRED"],
        ["ACTIVE", "PENDING"],
        ["ACTIVE", "EXPIRED"],
        ["PAST_DUE", "PENDING"],

        ["CANCELLED", "ACTIVE"],
        ["CANCELLED", "PENDING"],

        ["EXPIRED", "ACTIVE"],
        ["EXPIRED", "PENDING"],
    ])(
        "rejects %s -> %s",
        (current, next) => {
            expect(
                canTransition(current, next)
            ).toBe(false);
        }
    );

    test("throws a conflict for invalid transitions", () => {
        expect(() => {
            assertTransition(
                "CANCELLED",
                "ACTIVE"
            );
        }).toThrow(
            "Invalid subscription transition"
        );
    });

});