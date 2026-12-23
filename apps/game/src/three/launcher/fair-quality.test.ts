import { expect, it } from "vitest";

import type { GraphicsQuality } from "@/three/graphics-preferences";

import { FramePace } from "./fair-quality";

const settleAt = (starting: GraphicsQuality, paceAt: (quality: GraphicsQuality, frame: number) => number) => {
  const pace = new FramePace();
  let quality = starting;
  for (let frame = 0; frame < 1_000; frame += 1) {
    const fair = pace.watch(1 / paceAt(quality, frame), quality);
    if (!fair) continue;
    if ("kept" in fair) return fair.kept;
    quality = fair.next;
  }
  throw new Error("The quality never settled");
};

it("keeps High where the device draws it at 60 frames a second, a few hitches included", () => {
  expect(settleAt("high", (_, frame) => (frame % 40 === 0 ? 5 : 60))).toBe("high");
});

it("comes down to Balanced where High is drawn at 42 frames a second and Balanced at 53", () => {
  expect(settleAt("high", (quality) => (quality === "high" ? 42 : 53))).toBe("balanced");
});

it("comes down to Low where neither holds its pace", () => {
  expect(settleAt("high", () => 20)).toBe("low");
});
