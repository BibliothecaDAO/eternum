import { readFileSync } from "node:fs";
import { FRONTIER_TROOP_NAMES, type TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { FRONTIER_TROOP_TIER } from "@/ui/features/frontier/deploy/frontier-troops";
import { resolveClipTroopModel } from "./clip-troop-army-layer";
import { TROOP_CLIPS } from "./clip-troop-models";

const clipsIn = (file: string): string[] => {
  const glb = readFileSync(new URL(`../../../../public/models/${file}`, import.meta.url));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as {
    animations?: { name: string }[];
  };
  return (json.animations ?? []).map(({ name }) => name);
};

const FRONTIER_TROOPS = Object.keys(FRONTIER_TROOP_NAMES) as TroopType[];

describe("every Frontier troop's clips", () => {
  it.each(FRONTIER_TROOPS)("a Frontier %s on land carries every clip the game plays for it", (category) => {
    const model = resolveClipTroopModel(category, FRONTIER_TROOP_TIER, false);
    expect(model).toBeDefined();
    const clips = clipsIn(model!.file);
    expect(Object.values(TROOP_CLIPS).filter((clip) => !clips.includes(clip))).toEqual([]);
  });

  it.each(FRONTIER_TROOPS)("a Frontier %s at sea is drawn as its boat, which plays no clip", (category) => {
    expect(resolveClipTroopModel(category, FRONTIER_TROOP_TIER, true)).toBeUndefined();
  });
});
