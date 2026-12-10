import { describe, expect, it, vi } from "vitest";

import { LOOP_SAMPLE_MS, LoopStallWatch, LoopWork } from "./loop-stall";

const MIB = 1024 * 1024;

const memorySample = (mib: Record<"heapUsed" | "heapTotal" | "external" | "arrayBuffers" | "rss", number>) =>
  Object.fromEntries(Object.entries(mib).map(([field, value]) => [field, value * MIB])) as typeof mib;

const watchFixture = () => {
  let now = 0;
  let memory = memorySample({ heapUsed: 3_400, heapTotal: 3_500, external: 300, arrayBuffers: 40, rss: 3_600 });
  const log = { warn: vi.fn() };
  const work = new LoopWork(() => now);
  const watch = new LoopStallWatch(
    () => now,
    () => memory,
    log,
    work,
  );
  return {
    work,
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

  it("names a stall with its length, the memory on either side split by kind, and the work last started before it ended", () => {
    const { stalls, tickAfter, work } = watchFixture();

    tickAfter(LOOP_SAMPLE_MS);
    work.mark("http:snapshot");
    tickAfter(
      LOOP_SAMPLE_MS + 4_125,
      memorySample({ heapUsed: 1_200, heapTotal: 1_900, external: 1_450, arrayBuffers: 1_100, rss: 4_700 }),
    );

    expect(stalls()).toEqual([
      {
        arrayBuffersAfterMib: 1_100,
        arrayBuffersBeforeMib: 40,
        event: "herald_loop_stall",
        externalAfterMib: 1_450,
        externalBeforeMib: 300,
        heapAfterMib: 1_200,
        heapBeforeMib: 3_400,
        heapTotalAfterMib: 1_900,
        heapTotalBeforeMib: 3_500,
        lagMs: 4_125,
        lastWork: "http:snapshot",
        lastWorkAgoMs: 4_225,
        rssAfterMib: 4_700,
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
