import { AnimationClip, NumberKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";
import { compareClipNames, startClipAtZero } from "./beast-new-rigged-stage";

describe("new rigged beasts", () => {
  it("lists takes by action, then by take number", () => {
    const names = ["death", "attack_10", "hit", "idle_2", "attack_2", "attack", "idle", "death_2"];
    expect([...names].sort(compareClipNames)).toEqual([
      "idle",
      "idle_2",
      "attack",
      "attack_2",
      "attack_10",
      "hit",
      "death",
      "death_2",
    ]);
  });

  it("starts a take exported mid-timeline at zero, keeping its length", () => {
    const clip = new AnimationClip("attack_3", -1, [
      new NumberKeyframeTrack(".a", [8.23, 9.37], [0, 1]),
      new NumberKeyframeTrack(".b", [8.5, 9], [0, 1]),
    ]);
    startClipAtZero(clip);
    expect(clip.tracks[0].times[0]).toBeCloseTo(0);
    expect(clip.tracks[1].times[0]).toBeCloseTo(0.27);
    expect(clip.duration).toBeCloseTo(1.14);
  });
});
