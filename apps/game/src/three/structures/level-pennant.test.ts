import { Box3, Color } from "three";
import { describe, expect, it } from "vitest";
import { addFlutteringPennant, type AnimatedKitPart } from "./building-motion-material";
import type { RealmBuildingTier } from "./realm-building-kit";

const POLE_HEIGHT = 0.6;
const SHIPPED_PENNANT = { min: [-0.022, 0, -0.022], max: [0.182, POLE_HEIGHT + 0.04, 0.022] } as const;
const LEVELS: readonly (RealmBuildingTier | null)[] = [null, 1, 2, 3, 4, 5];
const NUMERAL_INKS = new Set([new Color("#f6e2a6").getHexString(), new Color("#2a1d12").getHexString()]);

function pennantOf(level: RealmBuildingTier | null): AnimatedKitPart[] {
  const parts: AnimatedKitPart[] = [];
  addFlutteringPennant(parts, { x: 0, y: 0, z: 0, poleHeight: POLE_HEIGHT, clothColor: "#a32a2a", level });
  return parts;
}

function boundsOf(parts: readonly AnimatedKitPart[]): Box3 {
  const bounds = new Box3();
  for (const part of parts) {
    part.geometry.computeBoundingBox();
    bounds.union(part.geometry.boundingBox!);
  }
  return bounds;
}

describe("a building's level pennant", () => {
  it.each(LEVELS)("flies level %s at exactly the shipped pennant's size", (level) => {
    const bounds = boundsOf(pennantOf(level));
    expect(bounds.min.toArray().map((value) => Number(value.toFixed(3)) || 0)).toEqual(SHIPPED_PENNANT.min);
    expect(bounds.max.toArray().map((value) => Number(value.toFixed(3)) || 0)).toEqual(SHIPPED_PENNANT.max);
  });

  it("writes the level as a Roman numeral on both faces, one stroke for I, two for each V, none without a level", () => {
    const strokes = (level: RealmBuildingTier | null) =>
      pennantOf(level).filter((part) => NUMERAL_INKS.has(new Color(part.color).getHexString())).length;
    expect(LEVELS.map(strokes)).toEqual([0, 2, 4, 6, 6, 4]);
  });

  it("climbs from iron to gold, adding a ring on the pole at each of the first levels", () => {
    const metalOf = (level: RealmBuildingTier) =>
      pennantOf(level).filter((part) => part.geometry.type === "TorusGeometry");
    expect(([1, 2, 3, 4, 5] as const).map((level) => metalOf(level).length)).toEqual([0, 1, 2, 3, 3]);
    const finials = ([1, 2, 3, 4, 5] as const).map(
      (level) => pennantOf(level).find((part) => part.geometry.type === "OctahedronGeometry")!.color,
    );
    expect(new Set(finials).size).toBe(5);
  });
});
