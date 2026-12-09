import { describe, expect, it } from "vitest";

import { consumeDominantFrameWorkOwner } from "@/three/frame-work-owner";
import { createBrowserScheduler } from "./browser-scheduler";

describe("browser game-sync scheduler", () => {
  it("counts a store write as sync:ingest when it runs after the frame task has awaited", async () => {
    const scheduler = createBrowserScheduler();
    consumeDominantFrameWorkOwner();
    await Promise.resolve();

    expect(scheduler.runWrite(() => 7)).toBe(7);
    expect(consumeDominantFrameWorkOwner()?.owner).toBe("sync:ingest");
  });
});
