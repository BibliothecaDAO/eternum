import { expect, it } from "vitest";

import { AudioCategory } from "../types";
import { DEFAULT_VOLUMES, gainOf, volumesOfGains } from "./volumes";

it("stands at 50 where the music and the effects play as loud as they did", () => {
  expect(DEFAULT_VOLUMES[AudioCategory.MUSIC]).toBe(0.5);
  expect(gainOf(AudioCategory.MUSIC, 0.5)).toBeCloseTo(0.08, 9);
  expect(gainOf(AudioCategory.UI, 0.5)).toBeCloseTo(0.2, 9);
  expect(gainOf(AudioCategory.COMBAT, 0.5)).toBeCloseTo(0.1, 9);
  expect([gainOf(AudioCategory.UI, 0), gainOf(AudioCategory.UI, 1)]).toEqual([0, 1]);
});

it("keeps what a player set by hand as loud as it was, and brings what they never touched to 50", () => {
  const volumes = volumesOfGains({ [AudioCategory.MUSIC]: 0.4, [AudioCategory.UI]: 0.2, [AudioCategory.COMBAT]: 0 });
  expect(gainOf(AudioCategory.MUSIC, volumes[AudioCategory.MUSIC])).toBeCloseTo(0.4, 9);
  expect(volumes[AudioCategory.UI]).toBeCloseTo(0.5, 9);
  expect(volumes[AudioCategory.COMBAT]).toBe(0);
  expect(volumes[AudioCategory.RESOURCE]).toBeCloseTo(0.5, 9);
});
