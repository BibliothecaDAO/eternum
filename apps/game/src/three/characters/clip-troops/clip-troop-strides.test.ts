import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { type AnimationSampler, type Node, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { T1_CLIP_TROOP_MODELS } from "./clip-troop-models";

const SAMPLES = 240;

const readModel = async (file: string) => {
  const { createDecoderModule } = createRequire(import.meta.url)("draco3dgltf");
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "draco3d.decoder": await createDecoderModule() });
  return io.readBinary(readFileSync(new URL(`../../../../public/models/${file}`, import.meta.url)));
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

const measureStrideSpeeds = async (file: string, worldScale: number) => {
  const root = (await readModel(file)).getRoot();
  const parents = new Map<Node, Node>();
  root.listNodes().forEach((node) => node.listChildren().forEach((child) => parents.set(child, node)));
  const feet = root.listNodes().filter((node) => /^mixamorig:(Left|Right)(Foot|ToeBase)$/.test(node.getName()));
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
  return { walk: speedOf("walk"), run: speedOf("run") };
};

describe("a foot troop's stride speeds", () => {
  it.each(
    Object.values(T1_CLIP_TROOP_MODELS).flatMap((model) =>
      model.strideSpeeds ? [{ file: model.file, worldScale: model.worldScale, strides: model.strideSpeeds }] : [],
    ),
  )("are the ground its planted foot covers in $file's walk and run clips", async ({ file, worldScale, strides }) => {
    const measured = await measureStrideSpeeds(file, worldScale);
    expect(Math.abs(measured.walk / strides.walk - 1)).toBeLessThan(0.03);
    expect(Math.abs(measured.run / strides.run - 1)).toBeLessThan(0.03);
  });
});
