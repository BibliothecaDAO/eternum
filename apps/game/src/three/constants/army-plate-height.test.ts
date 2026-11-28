// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { ARMY_MODEL_TOP as PROBED_ARMY_TOP } from "../../../scripts/client-playtest/plates.mjs";
import { T1_CLIP_TROOP_MODELS } from "../characters/clip-troops/clip-troop-models";
import { SHIP_WORLD_SCALE } from "../characters/ships/ship-design";
import { isProceduralShipPath, resolveProceduralShipKit } from "../characters/ships/ship-kit";
import { ModelType } from "../types/army";
import { getArmyGroundOffset } from "../utils/model-grounding";
import {
  ARMY_MODEL_TOP,
  ARMY_PLATE_HEIGHT,
  isClipTroopModelType,
  isShipModel,
  MODEL_TYPE_TO_FILE,
} from "./army-constants";

/** How far over every army's drawn top its token's foot stands at least, and at most over the tallest one. */
const CLEARANCE = 0.15;
const LOOSEST = 0.2;

/** A model's meshes as the army model draws them: its raw geometry, without the file's node transforms. */
const rawMeshes = async (io: NodeIO, path: string) => {
  const document = await io.readBinary(readFileSync(new URL(`../../../public/models/${path}`, import.meta.url)));
  return document
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .map(
      (primitive) =>
        new Mesh(
          new BufferGeometry().setAttribute(
            "position",
            new Float32BufferAttribute(primitive.getAttribute("POSITION")!.getArray()!, 3),
          ),
        ),
    );
};

const topOf = (meshes: readonly Mesh[]) =>
  Math.max(...meshes.map((mesh) => (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox!.max.y)));

/**
 * Each army's top as players see it on its tile: a land model grounded by its lowest vertex (`getArmyGroundOffset`, as
 * the army model places it), a ship at its waterline and world scale, and the T1 knight as it ships, its articulated
 * model standing at `T1_KNIGHT_WORLD_SCALE`.
 */
const proceduralShipMeshes = (path: string): Mesh[] => {
  const gltf = resolveProceduralShipKit(path);
  if (!gltf) throw new Error(`Unknown procedural ship path: ${path}`);
  const meshes: Mesh[] = [];
  gltf.scene.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
};

const CLIP_TROOP_WORLD_SCALE_BY_FILE = new Map(
  Object.values(T1_CLIP_TROOP_MODELS).map((model) => [model.file, model.worldScale]),
);

const clipTroopDrawnTop = async (io: NodeIO, path: string): Promise<number> => {
  const worldScale = CLIP_TROOP_WORLD_SCALE_BY_FILE.get(path);
  if (worldScale === undefined) throw new Error(`Unknown clip troop model path: ${path}`);
  const document = await io.readBinary(readFileSync(new URL(`../../../public/models/${path}`, import.meta.url)));
  const box = new Box3();
  const matrix = new Matrix4();
  const vertex = new Vector3();
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    matrix.fromArray(node.getWorldMatrix());
    for (const primitive of mesh.listPrimitives()) {
      const positions = primitive.getAttribute("POSITION")!.getArray()!;
      for (let i = 0; i < positions.length; i += 3) {
        vertex.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(matrix);
        box.expandByPoint(vertex);
      }
    }
  }
  return box.max.y * worldScale;
};

const drawnTops = async () => {
  const { createDecoderModule } = createRequire(import.meta.url)("draco3dgltf");
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "draco3d.decoder": await createDecoderModule() });
  const tops: { model: string; top: number }[] = [];
  for (const [modelType, file] of Object.entries(MODEL_TYPE_TO_FILE) as [ModelType, string][]) {
    if (isClipTroopModelType(modelType)) {
      tops.push({ model: file, top: await clipTroopDrawnTop(io, file) });
      continue;
    }
    const meshes = isProceduralShipPath(file) ? proceduralShipMeshes(file) : await rawMeshes(io, file);
    const top = isShipModel(modelType)
      ? topOf(meshes) * SHIP_WORLD_SCALE
      : topOf(meshes) + getArmyGroundOffset(meshes, modelType);
    tops.push({ model: file, top });
  }
  return tops;
};

describe("an army's label point (the owner, 2026-10-20: 'label should be above not on the army')", () => {
  it("stands over every army as drawn, and no further over the tallest than it needs", async () => {
    const tops = await drawnTops();
    expect(tops).toHaveLength(Object.keys(MODEL_TYPE_TO_FILE).length);
    for (const { model, top } of tops)
      expect({ model, clear: ARMY_PLATE_HEIGHT - top >= CLEARANCE }).toEqual({ model, clear: true });
    const tallest = Math.max(...tops.map(({ top }) => top));
    expect(ARMY_PLATE_HEIGHT - tallest).toBeLessThanOrEqual(LOOSEST);
    // The pointer meets an army up to the tallest army as drawn, and the live proof measures its label against it.
    expect(Math.abs(ARMY_MODEL_TOP - tallest)).toBeLessThan(0.01);
    expect(PROBED_ARMY_TOP).toBe(ARMY_MODEL_TOP);
  });
});
