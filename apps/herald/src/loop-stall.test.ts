import { describe, expect, it, vi } from "vitest";

import { LOOP_SAMPLE_MS, LoopStallWatch } from "./loop-stall";

const MIB = 1024 * 1024;

const watchFixture = () => {
  let now = 0;
  let memory = { heapUsed: 3_400 * MIB, rss: 3_600 * MIB };
  const log = { warn: vi.fn() };
  const watch = new LoopStallWatch(
    () => now,
    () => memory,
    log,
  );
  return {
    tickAfter: (ms: number, next = memory) => {
      now += ms;
      memory = next;
      watch.tick();
    },
    stalls: () => log.warn.mock.calls.map(([line]) => JSON.parse(line as string)),
  };
};

describe("LoopStallWatch", () => {
  it("says nothing while the loop keeps time, up to a tick 500 ms late", () => {
    const { stalls, tickAfter } = watchFixture();

    tickAfter(LOOP_SAMPLE_MS);
    tickAfter(LOOP_SAMPLE_MS + 500);

    expect(stalls()).toEqual([]);
  });

  it("names a stall with its length and the heap and resident memory on either side of it", () => {
    const { stalls, tickAfter } = watchFixture();

    tickAfter(LOOP_SAMPLE_MS);
    tickAfter(LOOP_SAMPLE_MS + 4_125, { heapUsed: 1_200 * MIB, rss: 3_500 * MIB });

    expect(stalls()).toEqual([
      {
        event: "herald_loop_stall",
        heapAfterMib: 1_200,
        heapBeforeMib: 3_400,
        lagMs: 4_125,
        rssAfterMib: 3_500,
        rssBeforeMib: 3_600,
      },
    ]);
  });

  it("measures each stall from the tick before it, not from the last stall", () => {
    const { stalls, tickAfter } = watchFixture();

    tickAfter(LOOP_SAMPLE_MS + 900);
    tickAfter(LOOP_SAMPLE_MS);
    tickAfter(LOOP_SAMPLE_MS + 700);

    expect(stalls().map((stall) => stall.lagMs)).toEqual([900, 700]);
  });
});
