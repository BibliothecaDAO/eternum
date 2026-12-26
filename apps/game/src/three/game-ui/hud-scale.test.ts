import { expect, it } from "vitest";

import { hudScaleFor } from "./hud-scale";

it.each([
  [1_260, 735],
  [1_280, 720],
  [1_366, 768],
  [1_440, 900],
  [1_536, 864],
  [1_920, 1_080],
])("keeps a match's words readable on a laptop of %i by %i", (width, height) => {
  expect(hudScaleFor(width, height)).toBeGreaterThanOrEqual(0.8);
});

it("draws a match's interface larger on a larger screen", () => {
  const scales = [hudScaleFor(1_920, 1_080), hudScaleFor(2_560, 1_440), hudScaleFor(3_840, 2_160)];
  expect(scales).toEqual([...new Set(scales)].sort((a, b) => a - b));
});

it.each([
  [1_440, 900],
  [1_920, 1_080],
  [2_560, 1_080],
  [3_440, 1_440],
])("keeps the six places of the left column on a page of %i by %i", (width, height) => {
  const sixPlacesHigh = 1_050;
  expect(sixPlacesHigh * hudScaleFor(width, height)).toBeLessThanOrEqual(height + 1);
});
