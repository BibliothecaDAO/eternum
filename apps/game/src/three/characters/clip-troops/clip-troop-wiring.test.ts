import { readFileSync } from "node:fs";
import { TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { resolveClipTroopModel } from "./clip-troop-army-layer";
import { TROOP_CLIPS } from "./clip-troop-models";

const clipsIn = (file: string): string[] => {
  const glb = readFileSync(new URL(`../../../../public/models/${file}`, import.meta.url));
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as {
    animations?: { name: string }[];
  };
  return (json.animations ?? []).map(({ name }) => name);
};

const ARMIES = Object.values(TroopType).flatMap((category) =>
  Object.values(TroopTier).flatMap((tier) => [false, true].map((naval) => ({ category, tier, naval }))),
);

describe("every troop's clips", () => {
  it.each(ARMIES.filter(({ category, tier, naval }) => resolveClipTroopModel(category, tier, naval)))(
    "a $tier $category on land carries every clip the game plays for it",
    ({ category, tier, naval }) => {
      const clips = clipsIn(resolveClipTroopModel(category, tier, naval)!.file);
      expect(Object.values(TROOP_CLIPS).filter((clip) => !clips.includes(clip))).toEqual([]);
    },
  );

  it("draws without clips, gliding, only the tiers and boats no clip model is made for yet", () => {
    const unanimated = ARMIES.filter(({ category, tier, naval }) => !resolveClipTroopModel(category, tier, naval)).map(
      ({ category, tier, naval }) => `${tier} ${category}${naval ? " at sea" : ""}`,
    );
    expect(unanimated.filter((army) => !army.includes("at sea") && army.startsWith(TroopTier.T1))).toEqual([]);
    expect(unanimated).toHaveLength(ARMIES.length - Object.values(TroopType).length);
  });
});
