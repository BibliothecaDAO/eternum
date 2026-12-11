import { readFileSync } from "node:fs";
import { Group, Matrix4, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { parseGlb } from "../../../scripts/lib/model-io.mjs";
import { T1_CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { RIGGED_BEAST_SPECS } from "../structures/rigged-beasts";
import { worldYawBetween, worldYawFromDirection } from "./unit-facing";

interface GltfNodeJson {
  name?: string;
  children?: number[];
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}

interface GltfJson {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNodeJson[];
}

function readGlbHierarchy(relativePublicPath: string): Group {
  const bytes = readFileSync(new URL(`../../../public/${relativePublicPath}`, import.meta.url));
  const gltf = parseGlb(bytes).json as GltfJson;
  const objects = (gltf.nodes ?? []).map((node, index) => {
    const object = new Object3D();
    object.name = node.name ?? `node_${index}`;
    if (node.matrix) {
      new Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
    } else {
      if (node.translation) object.position.fromArray(node.translation);
      if (node.rotation) object.quaternion.fromArray(node.rotation);
      if (node.scale) object.scale.fromArray(node.scale);
    }
    return object;
  });
  (gltf.nodes ?? []).forEach((node, index) => {
    for (const child of node.children ?? []) objects[index].add(objects[child]);
  });
  const root = new Group();
  const sceneNodes = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? [];
  for (const nodeIndex of sceneNodes) root.add(objects[nodeIndex]);
  root.updateMatrixWorld(true);
  return root;
}

function findBone(root: Object3D, pattern: RegExp): Object3D | undefined {
  let matched: Object3D | undefined;
  root.traverse((object) => {
    if (!matched && pattern.test(object.name)) matched = object;
  });
  return matched;
}

function findWorldPosition(root: Object3D, pattern: RegExp): Vector3 {
  const matched = findBone(root, pattern);
  if (!matched) throw new Error(`Expected bone matching ${pattern}`);
  return matched.getWorldPosition(new Vector3());
}

const LEFT_SHOULDER = /(leftarm|leftshoulder|l_upperarm|l_clavicle)$/i;

function headingOverHips(root: Object3D): number {
  const heading = findWorldPosition(root, /head$/i).sub(findWorldPosition(root, /(hips|pelvis)$/i));
  return new Vector3(heading.x, 0, heading.z).normalize().z;
}

const UP = new Vector3(0, 1, 0);

describe("unit facing convention", () => {
  it("computes +Z-forward world yaw for cardinal and diagonal moves and preserves fallback at zero distance", () => {
    expect(worldYawFromDirection(0, 1)).toBeCloseTo(0);
    expect(worldYawFromDirection(1, 0)).toBeCloseTo(Math.PI / 2);
    expect(worldYawFromDirection(0, -1)).toBeCloseTo(Math.PI);
    expect(worldYawFromDirection(-1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(worldYawFromDirection(Math.sqrt(3) / 2, 0.5)).toBeCloseTo(Math.PI / 3);
    expect(worldYawFromDirection(0, 0, 1.25)).toBe(1.25);

    expect(worldYawBetween({ x: 2, z: 3 }, { x: 2, z: 8 })).toBeCloseTo(0);
    expect(worldYawBetween({ x: 2, z: 3 }, { x: 6, z: 3 })).toBeCloseTo(Math.PI / 2);
    expect(worldYawBetween({ x: 2, z: 3 }, { x: 2, z: 3 }, -0.7)).toBe(-0.7);
  });

  it("matches the +Z forward axis of every shipped rigged T1 troop and Frontier beast GLB, a beast without arms by its head over its hips", () => {
    const riggedAssets = [
      ...Object.values(T1_CLIP_TROOP_MODELS).map((model) => `models/${model.file}`),
      ...Object.values(RIGGED_BEAST_SPECS).map((spec) => spec.path.replace(/^\//, "")),
    ];

    for (const assetPath of riggedAssets) {
      const root = readGlbHierarchy(assetPath);
      if (!findBone(root, LEFT_SHOULDER)) {
        expect({ assetPath, headForward: headingOverHips(root) > 0.98 }).toEqual({ assetPath, headForward: true });
        continue;
      }
      const leftShoulder = findWorldPosition(root, LEFT_SHOULDER);
      const rightShoulder = findWorldPosition(root, /(rightarm|rightshoulder|r_upperarm|r_clavicle)$/i);
      const forward = new Vector3().crossVectors(leftShoulder.sub(rightShoulder), UP).normalize();
      expect({ assetPath, forwardZ: Number(forward.z.toFixed(3)) }).toEqual({ assetPath, forwardZ: 1 });

      const leftFoot = findWorldPosition(root, /(leftfoot|l_foot)$/i);
      const leftToe = findWorldPosition(root, /(lefttoe_end|lefttoebase|l_toe0nub|l_toe0)$/i);
      expect({ assetPath, toeForward: leftToe.z - leftFoot.z > 0 }).toEqual({ assetPath, toeForward: true });
    }
  });
});
