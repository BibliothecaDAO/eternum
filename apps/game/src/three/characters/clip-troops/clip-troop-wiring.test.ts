import { readFileSync } from "node:fs";
import { FRONTIER_TROOP_NAMES, TroopType } from "@bibliothecadao/types";
import { AnimationClip, PropertyBinding, QuaternionKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";

import { FRONTIER_TROOP_TIER } from "@/ui/features/frontier/deploy/frontier-troops";
import { strikeHitTime } from "@/three/utils/clip-moments";
import { clipVariantsOf } from "../clip-variants";
import { resolveClipTroopModel } from "./clip-troop-army-layer";
import { TROOP_CLIPS } from "./clip-troop-models";

interface GlbAnimations {
  nodes: { name?: string }[];
  accessors: { bufferView: number; byteOffset?: number; count: number; type: "SCALAR" | "VEC4" }[];
  bufferViews: { byteOffset?: number }[];
  animations?: {
    name: string;
    channels: { sampler: number; target: { node: number; path: string } }[];
    samplers: { input: number; output: number }[];
  }[];
}

const glbOf = (file: string) => {
  const glb = readFileSync(new URL(`../../../../public/models/${file}`, import.meta.url));
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString()) as GlbAnimations;
  const binary = 20 + jsonLength + 8;
  const floats = (index: number): Float32Array => {
    const accessor = json.accessors[index]!;
    const start = binary + (json.bufferViews[accessor.bufferView]!.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const length = accessor.count * (accessor.type === "VEC4" ? 4 : 1);
    return new Float32Array(glb.buffer.slice(glb.byteOffset + start, glb.byteOffset + start + length * 4));
  };
  return { json, floats };
};

const clipsIn = (file: string): string[] => (glbOf(file).json.animations ?? []).map(({ name }) => name);

const turnsIn = (file: string, clipName: string): AnimationClip => {
  const { json, floats } = glbOf(file);
  const animation = json.animations!.find(({ name }) => name === clipName)!;
  const turns = animation.channels
    .filter(({ target }) => target.path === "rotation")
    .map(({ sampler, target }) => {
      const { input, output } = animation.samplers[sampler]!;
      const node = PropertyBinding.sanitizeNodeName(json.nodes[target.node]!.name ?? "");
      return new QuaternionKeyframeTrack(`${node}.quaternion`, floats(input), floats(output));
    });
  return new AnimationClip(clipName, -1, turns);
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

  it.each(FRONTIER_TROOPS)(
    "every strike a Frontier %s plays releases inside its clip: a shot at its loose, any other blow at its arm's fastest turn",
    (category) => {
      const { file, shots } = resolveClipTroopModel(category, FRONTIER_TROOP_TIER, false)!;
      const variants = clipVariantsOf(clipsIn(file), TROOP_CLIPS.strike);
      const strikes = shots ? Object.keys(shots) : variants;
      expect(strikes.length).toBeGreaterThan(0);
      for (const strike of strikes) {
        expect(variants, `${category} ${strike}`).toContain(strike);
        const clip = turnsIn(file, strike);
        const release = shots?.[strike] ?? strikeHitTime(clip);
        expect(release, `${category} ${strike}`).toBeGreaterThan(0);
        expect(release, `${category} ${strike}`).toBeLessThan(clip.duration);
      }
    },
  );

  it("an Archer only shoots, and gives each shot the moment its arrow leaves the bow", () => {
    const { shots } = resolveClipTroopModel(TroopType.Archer, FRONTIER_TROOP_TIER, false)!;
    expect(Object.keys(shots ?? {}).length).toBeGreaterThan(0);
  });
});
