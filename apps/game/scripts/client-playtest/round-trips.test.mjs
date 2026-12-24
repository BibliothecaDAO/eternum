import { describe, expect, it } from "vitest";

import { keptBetweenTrips } from "./steps/round-trips.mjs";

const returns = (heapMb, gpuMb) => heapMb.map((heap, index) => ({ heapMb: heap, gpuMb: gpuMb[index] }));
const FLAT = [400, 400, 400, 400];

describe("what Home holds after each match", () => {
  it("lets the first match warm up and a small rise pass", () => {
    expect(keptBetweenTrips(returns([60, 93, 95, 96], [200, 400, 400, 401]))).toMatchObject({
      status: "completed",
      gained: { heapMb: 3, gpuMb: 1 },
    });
  });

  it("fails a match left behind in the page's memory, or in the GPU's", () => {
    expect(keptBetweenTrips(returns([90, 93, 108, 123], FLAT))).toMatchObject({
      status: "failed",
      gained: { heapMb: 30, gpuMb: 0 },
    });
    expect(keptBetweenTrips(returns([90, 93, 94, 95], [400, 400, 440, 480]))).toMatchObject({
      status: "failed",
      gained: { heapMb: 2, gpuMb: 80 },
    });
  });
});
