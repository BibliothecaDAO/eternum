import { expect, test } from "bun:test";
import { isBusy } from "./pressure";

const stalled = (memory: number, io: number, cpu: number) => ({
  memory: { some: memory, full: 0 },
  io: { some: io, full: 0 },
  cpu: { some: cpu, full: 0 },
});

test("a machine is busy when its tasks wait for memory or processor past a tenth of the time", () => {
  expect(isBusy(stalled(0.9, 4.7, 6.2))).toBe(false);
  expect(isBusy(stalled(0.3, 0.1, 15.3))).toBe(true);
  expect(isBusy(stalled(15.3, 0.1, 0.3))).toBe(true);
});

test("waits for the disk excuse nothing: Herald can cause them, and no budget of its own would show it", () => {
  expect(isBusy(stalled(0.3, 40, 0.3))).toBe(false);
});
