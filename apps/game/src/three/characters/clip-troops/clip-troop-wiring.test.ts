import { readFileSync } from "node:fs";
import { FRONTIER_TROOP_NAMES, TroopType } from "@bibliothecadao/types";
import { AnimationClip, PropertyBinding, QuaternionKeyframeTrack } from "three";
import { describe, expect, it } from "vitest";

import { FRONTIER_TROOP_TIER } from "@/ui/features/frontier/deploy/frontier-troops";
import { strikeHitTime } from "@/three/utils/clip-moments";
import { clipVariantsOf } from "../clip-variants";
import { ClipTroopActor } from "./clip-troop-actor";
import { resolveClipTroopModel } from "./clip-troop-army-layer";
import { fakeClipTroopTemplate } from "./clip-troop-fixtures";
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

const TICK = 1 / 60;

const landingOf = (actor: ClipTroopActor, strike: string): number => {
  let elapsed = 0;
  let landedAt: number | null = null;
  actor.playOnce(strike, () => (landedAt = elapsed));
  while (landedAt === null && elapsed < 5) {
    elapsed += TICK;
    actor.update(TICK);
  }
  return landedAt ?? Infinity;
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
    "a Frontier %s lands every strike it plays inside its clip: a shot at its loose, any other blow at its arm's fastest turn",
    (category) => {
      const model = resolveClipTroopModel(category, FRONTIER_TROOP_TIER, false)!;
      const variants = clipVariantsOf(clipsIn(model.file), TROOP_CLIPS.strike);
      const clips = variants.map((strike) => turnsIn(model.file, strike));
      const actor = new ClipTroopActor({ ...fakeClipTroopTemplate([]), clips, model });
      expect(actor.strikeClips.length).toBeGreaterThan(0);
      for (const strike of actor.strikeClips) {
        const clip = clips.find(({ name }) => name === strike)!;
        expect(clip, `${category} ${strike}`).toBeDefined();
        const release = model.shots?.[strike] ?? strikeHitTime(clip);
        expect(release, `${category} ${strike}`).toBeLessThan(clip.duration);
        expect(landingOf(actor, strike), `${category} ${strike}`).toBeCloseTo(release, 1);
      }
    },
  );

  it("an Archer shoots with its shots alone, never the swing of its bow, and looses each as its arrow leaves the bow", () => {
    const model = resolveClipTroopModel(TroopType.Archer, FRONTIER_TROOP_TIER, false)!;
    const variants = clipVariantsOf(clipsIn(model.file), TROOP_CLIPS.strike);
    const actor = new ClipTroopActor({
      ...fakeClipTroopTemplate([]),
      clips: variants.map((strike) => turnsIn(model.file, strike)),
      model,
    });
    expect([...actor.strikeClips].sort()).toEqual(Object.keys(model.shots!).sort());
    expect(actor.strikeClips.length).toBeLessThan(variants.length);
    for (const shot of actor.strikeClips) {
      const armTurn = strikeHitTime(turnsIn(model.file, shot));
      expect(landingOf(actor, shot) - armTurn, shot).toBeGreaterThan(0.5);
    }
  });
});
