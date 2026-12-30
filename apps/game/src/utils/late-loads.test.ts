import { expect, it } from "vitest";

import { lateLoads } from "./late-loads";

const held = () => {
  let release = () => {};
  const until = new Promise<void>((resolve) => (release = resolve));
  return { until, release };
};

it("settles once every load has, the loads a finished load started too", async () => {
  const outer = held();
  const inner = held();
  const finished: string[] = [];
  const outerLoad = lateLoads.load(async () => {
    await outer.until;
    void lateLoads.load(async () => {
      await inner.until;
      finished.push("inner");
    });
    finished.push("outer");
  });
  const finishedWhenLoaded = lateLoads.settled().then(() => [...finished]);

  outer.release();
  await outerLoad;
  inner.release();

  expect(await finishedWhenLoaded).toEqual(["outer", "inner"]);
});

it("settles past a load that failed, and its caller still gets the failure", async () => {
  const load = lateLoads.load(() => Promise.reject(new Error("chunk gone")));

  await lateLoads.settled();

  await expect(load).rejects.toThrow("chunk gone");
});
