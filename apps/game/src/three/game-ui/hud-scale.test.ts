import { afterEach, expect, it, vi } from "vitest";

import { letterSizeOf } from "@/three/ui/ui-type";
import { SIX_PLACES_HIGH } from "@/ui/features/frontier/hud/hud-scale";

import { hudScaleFor, matchScaleFor } from "./hud-scale";
import { matchLook } from "./match-look";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [1_260, 735],
  [1_280, 720],
  [1_366, 768],
  [1_440, 900],
  [1_536, 864],
  [1_920, 1_080],
])("keeps a match's words readable on a laptop of %i by %i", (width, height) => {
  expect(matchScaleFor(width, height)).toBeGreaterThanOrEqual(0.8);
});

it.each([
  [1_024, 768],
  [1_280, 720],
  [1_440, 900],
  [1_920, 1_080],
])("draws no letter of a match under 12 pixels on a computer's screen of %i by %i", (width, height) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const roles = Object.values(matchLook("frontier", false).type);
  const letters = roles.flatMap((style) => [style, { ...style, size: 8 }]).map(letterSizeOf);
  expect(Math.min(...letters) * matchScaleFor(width, height)).toBeGreaterThanOrEqual(12);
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
  expect(SIX_PLACES_HIGH * hudScaleFor(width, height, SIX_PLACES_HIGH)).toBeLessThanOrEqual(height + 1);
});
