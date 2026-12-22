import { expect, it } from "vitest";

import { readTypedAmount } from "./typed-amount";

const whole = { min: 0, max: 5_000, decimals: false };
const decimal = { min: 0, max: 100, decimals: true };

it("reads whole units, held between the least and the most", () => {
  expect(["1,250", "1.5", "-500", "9000", "abc"].map((text) => readTypedAmount(text, whole))).toEqual([
    1_250, 1, 0, 5_000, 0,
  ]);
  expect(readTypedAmount("0", { ...whole, min: 1 })).toBe(1);
});

it("keeps a fraction in a decimal field", () => {
  expect(["0.", "12.75", "-2", "400"].map((text) => readTypedAmount(text, decimal))).toEqual([0, 12.75, 0, 100]);
});

it("tells nothing typed yet from an amount", () => {
  expect([readTypedAmount("  ", whole), readTypedAmount("", decimal)]).toEqual([null, null]);
});
