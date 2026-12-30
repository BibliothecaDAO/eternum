import { describe, expect, it } from "vitest";
import { productionOutput } from "./production-output";

describe("production paid by the second", () => {
  const farm = { last_settled_at: 40, production_rate: 7n };

  it("pays one second between consecutive settles and the same total for one long settle", () => {
    let total = 0n;
    for (let timestamp = 41; timestamp <= 3640; timestamp++) {
      const paid = productionOutput({ ...farm, last_settled_at: timestamp - 1 }, timestamp, []);
      expect(paid).toBe(7n);
      total += paid;
    }
    expect(total).toBe(3600n * 7n);
    expect(productionOutput(farm, 3640, [])).toBe(total);
  });

  it("never pays before the exact start or twice for the same second", () => {
    expect(productionOutput(farm, 39, [])).toBe(0n);
    expect(productionOutput(farm, 40, [])).toBe(0n);
    expect(productionOutput(farm, 41, [])).toBe(7n);
    expect(productionOutput(farm, 59, [])).toBe(133n);
    expect(productionOutput(farm, 60, [])).toBe(140n);
  });

  it("refuses invalid clocks", () => {
    for (const timestamp of [NaN, Infinity, 40.5]) {
      expect(() => productionOutput(farm, timestamp, [])).toThrow("clock");
      expect(() => productionOutput({ ...farm, last_settled_at: timestamp }, 100, [])).toThrow("clock");
    }
  });
});

it("pays each window at its own rate and the rest at the row's rate, however late it is settled", () => {
  const windows = [
    { rate: 9n, start: 103, end: 110 },
    { rate: 5n, start: 110, end: 115 },
  ];
  const farm = { last_settled_at: 100, production_rate: 7n };
  expect(productionOutput(farm, 103, windows)).toBe(21n);
  expect(productionOutput(farm, 112, windows)).toBe(3n * 7n + 7n * 9n + 2n * 5n);
  expect(productionOutput(farm, 120, windows)).toBe(3n * 7n + 7n * 9n + 5n * 5n + 5n * 7n);
  expect(productionOutput({ ...farm, last_settled_at: 112 }, 120, windows)).toBe(3n * 5n + 5n * 7n);
  expect(() => productionOutput(farm, 120, [...windows].reverse())).toThrow("windows");
});
