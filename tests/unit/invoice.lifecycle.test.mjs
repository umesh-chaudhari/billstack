import {
    describe,
    test,
    expect,
} from "@jest/globals";

import {
    canTransition,
    assertTransition,
} from "../../dist/src/modules/invoices/invoice.lifecycle.js";

describe("Invoice lifecycle", () => {

    test.each([
        ["OPEN", "PAID"],
        ["OPEN", "OVERDUE"],
        ["OPEN", "VOID"],

        ["OVERDUE", "PAID"],
        ["OVERDUE", "VOID"],
    ])(
        "allows %s -> %s",
        (current, next) => {
            expect(
                canTransition(current, next)
            ).toBe(true);
        }
    );

    test.each([
        ["PAID", "OPEN"],
        ["PAID", "VOID"],
        ["PAID", "OVERDUE"],

        ["VOID", "OPEN"],
        ["VOID", "PAID"],
    ])(
        "rejects %s -> %s",
        (current, next) => {
            expect(
                canTransition(current, next)
            ).toBe(false);
        }
    );

    test("prevents voided invoices from becoming paid", () => {
        expect(() => {
            assertTransition(
                "VOID",
                "PAID"
            );
        }).toThrow();
    });

});