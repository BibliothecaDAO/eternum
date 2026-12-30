import { nonEmpty } from "@/testing/non-empty";
import { createHash } from "node:crypto";
import { Mesh, Vector3, type Object3D } from "three";
import { expect, it } from "vitest";
import { paintPondGround, pictureSubject } from "@/ui/features/debug/kit-lab/picture-subject";
import references from "../../../asset-sources/facets/realm-model-references.json";
import catalog from "../../../asset-sources/facets/catalog.json";
import thumbnails from "../../../asset-sources/building-thumbnails.json";
import painted from "../../../asset-sources/painted-models.json";
import { BASE_REALM_ASSETS } from "./base-realm-kit";
import { createDeepGates } from "./deep-gate-kit";
import { createHyperstructureKit } from "./hyperstructure-kit";
import { NATURE_PATHS } from "./nature-kit";
import { resolveProceduralModel } from "./procedural-model-resolver";
import { TerrainVillageMap, POND_DEPTH } from "../terrain/terrain-village-map";
import { TerrainBiomeMap } from "../terrain/terrain-biome-map";

function sceneFor(model: string) {
  if (model === "procedural:hyperstructure") return createHyperstructureKit().scene;
  if (model.startsWith("gate:")) return [...createDeepGates()].find(({ aspect }) => model === `gate:${aspect}`)?.model;
  return resolveProceduralModel(model)?.scene;
}

function builtTriangles(scene: Object3D) {
  scene.updateMatrixWorld(true);
  const vertex = new Vector3();
  const triangles: string[] = [];
  scene.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const {
      index,
      attributes: { position, color },
    } = mesh.geometry;
    const paint = mesh.material.color?.toArray() ?? [];
    const corner = (at: number) => {
      const point = index ? index.getX(at) : at;
      vertex.fromBufferAttribute(position, point).applyMatrix4(mesh.matrixWorld);
      return [...vertex.toArray(), ...(color ? [color.getX(point), color.getY(point), color.getZ(point)] : paint)]
        .map((value) => Math.round(value * 10000))
        .join(",");
    };
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      triangles.push([corner(i), corner(i + 1), corner(i + 2)].sort().join("/"));
    }
  });
  expect(triangles.length).toBeGreaterThan(0);
  return triangles.sort().join("\n");
}

function paintedModel(model: string) {
  const scene = sceneFor(model);
  if (!scene) throw new Error(`No model for ${model}`);
  const digest = createHash("sha256").update(builtTriangles(pictureSubject(model, scene)));
  if (model === NATURE_PATHS.pond) {
    const village = new TerrainVillageMap();
    const biomes = new TerrainBiomeMap();
    paintPondGround(biomes, village);
    digest
      .update(village.texture.image.data!)
      .update(biomes.texture.image.data!)
      .update(JSON.stringify([village.span.value, POND_DEPTH]));
    village.dispose();
    biomes.dispose();
  }
  return digest.digest("hex");
}

it("matches each castle painting to its built model", () => {
  expect(nonEmpty(references).map(({ level }) => level)).toEqual(nonEmpty(BASE_REALM_ASSETS).map(({ level }) => level));
  for (const { level, path } of nonEmpty(BASE_REALM_ASSETS)) {
    const reference = references.find((entry) => entry.level === level)!;
    expect(reference.model).toBe(path);
    expect(paintedModel(path)).toBe(reference.modelSha256);
  }
});

it("matches construction and Facets to the painted triangles of every procedural model", () => {
  const models = new Set([
    ...Object.values(thumbnails).map((entry) => entry.model),
    ...catalog.icons.map((icon) => icon.source?.model),
  ]);
  const built: Record<string, string> = {};
  for (const model of nonEmpty([...models])) {
    if (!model || (!model.startsWith("procedural:") && !model.startsWith("gate:"))) continue;
    if (!references.some((reference) => reference.model === model)) built[model] = paintedModel(model);
  }
  expect(built).toEqual(painted);
});
