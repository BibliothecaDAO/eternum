import { fileURLToPath } from "node:url";
import type { TroopType } from "@bibliothecadao/types";
import type { AnimationSampler, Node } from "@gltf-transform/core";
import { Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { createModelIO } from "../../../../scripts/lib/model-io.mjs";
import { troopReach } from "../../combat/fighters";
import { CLIP_TROOP_MODELS, TROOP_CLIPS } from "./clip-troop-models";

const SAMPLES = 240;

const readModel = async (file: string) => {
  const io = await createModelIO();
  return io.read(fileURLToPath(new URL(`../../../../public/models/${file}`, import.meta.url)));
};

const sampleAt = (sampler: AnimationSampler, time: number): number[] => {
  const input = sampler.getInput()!.getArray()!;
  const output = sampler.getOutput()!.getArray()!;
  const width = output.length / input.length;
  let index = 0;
  while (index < input.length - 1 && input[index + 1] < time) index += 1;
  const next = Math.min(index + 1, input.length - 1);
  const span = input[next] - input[index];
  const share = span > 0 ? Math.min(1, Math.max(0, (time - input[index]) / span)) : 0;
  const from = Array.from(output.slice(index * width, index * width + width));
  const to = Array.from(output.slice(next * width, next * width + width));
  if (width === 4) {
    const turned = new Quaternion(...from).slerp(new Quaternion(...to), share);
    return [turned.x, turned.y, turned.z, turned.w];
  }
  return from.map((value, component) => value + (to[component] - value) * share);
};

const FEET = /^(mixamorig:(Left|Right)(Foot|ToeBase)|Bip01_[LR]_(Toe0|Finger0))$/;

const measurePace = async (file: string, worldScale: number, clipName: string) => {
  const root = (await readModel(file)).getRoot();
  const parents = new Map<Node, Node>();
  root.listNodes().forEach((node) => node.listChildren().forEach((child) => parents.set(child, node)));
  const onHooves = root.listNodes().some((node) => node.getName() === "Bip01_L_Toe0");
  const feet = root.listNodes().filter((node) => {
    const isHoof = node.getName().startsWith("Bip01");
    return FEET.test(node.getName()) && isHoof === onHooves;
  });
  const speedOf = (clip: string): number => {
    const animation = root.listAnimations().find((each) => each.getName() === clip)!;
    const tracks = new Map<Node, Partial<Record<"translation" | "rotation" | "scale", AnimationSampler>>>();
    let duration = 0;
    for (const channel of animation.listChannels()) {
      const node = channel.getTargetNode()!;
      const sampler = channel.getSampler()!;
      tracks.set(node, { ...tracks.get(node), [channel.getTargetPath()!]: sampler });
      duration = Math.max(duration, sampler.getInput()!.getArray()!.at(-1)!);
    }
    const local = (node: Node, time: number) => {
      const track = tracks.get(node) ?? {};
      return new Matrix4().compose(
        new Vector3(...(track.translation ? sampleAt(track.translation, time) : node.getTranslation())),
        new Quaternion(...(track.rotation ? sampleAt(track.rotation, time) : node.getRotation())),
        new Vector3(...(track.scale ? sampleAt(track.scale, time) : node.getScale())),
      );
    };
    const worldAt = (node: Node, time: number) => {
      let matrix = local(node, time);
      for (let parent = parents.get(node); parent; parent = parents.get(parent)) {
        matrix = local(parent, time).multiply(matrix);
      }
      return new Vector3().setFromMatrixPosition(matrix);
    };
    let travel = 0;
    let previous: Vector3[] | null = null;
    for (let sample = 0; sample <= SAMPLES; sample += 1) {
      const positions = feet.map((foot) => worldAt(foot, (duration * sample) / SAMPLES));
      if (previous) {
        const planted = positions.reduce((lowest, at, index) => (at.y < positions[lowest].y ? index : lowest), 0);
        travel += previous[planted].z - positions[planted].z;
      }
      previous = positions;
    }
    return (travel / duration) * worldScale;
  };
  return speedOf(clipName);
};

describe("a foot troop's run stride", () => {
  it.each(
    Object.values(CLIP_TROOP_MODELS).flatMap((model) =>
      model.runStride ? [{ file: model.file, worldScale: model.worldScale, runStride: model.runStride }] : [],
    ),
  )("is the ground its planted foot covers in $file's run clip", async ({ file, worldScale, runStride }) => {
    const measured = await measurePace(file, worldScale, TROOP_CLIPS.run);
    expect(Math.abs(measured / runStride - 1)).toBeLessThan(0.03);
  });
});

describe("a fight's walk to the foe", () => {
  const TROOPS = Object.entries(CLIP_TROOP_MODELS).map(([category, model]) => ({ category, ...model }));

  it.each(TROOPS)("has every clip of a fight in $file", async ({ category, file, walksUp }) => {
    const root = (await readModel(file)).getRoot();
    const clips = root.listAnimations().map((animation) => animation.getName());
    const { rest, strike, blowTaken, fall } = TROOP_CLIPS;
    expect(clips).toEqual(expect.arrayContaining([rest, strike, blowTaken, fall]));
    expect(troopReach(category as TroopType) === "melee").toBe(walksUp !== undefined);
  });

  it.each(TROOPS.flatMap(({ file, worldScale, walksUp }) => (walksUp ? [{ file, worldScale, walksUp }] : [])))(
    "goes at the pace of its planted foot in $file",
    async ({ file, worldScale, walksUp }) => {
      const measured = await measurePace(file, worldScale, walksUp.clip);
      expect(Math.abs(measured / walksUp.unitsPerSecond - 1)).toBeLessThan(0.05);
    },
  );
});
