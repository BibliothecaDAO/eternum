import { aspects } from "@bibliothecadao/types";
import { Mesh, PlaneGeometry, type Material, type Object3D } from "three";
import { describe, expect, it } from "vitest";

import {
  createCampGlowMaterial,
  createCampSmokeMaterial,
  createCampWarPennantMaterial,
} from "./structures/camp-materials";
import { createDeepGateKit } from "./structures/deep-gate-kit";
import { createHyperstructurePower } from "./structures/hyperstructure-power";
import { createStoneMaterial, createTrimMaterial } from "./structures/procgen-finish";
import { createProcgenGlowMaterial, HYPERSTRUCTURE_CHANNEL_GLOW } from "./structures/procgen-glow-material";
import { createGroundLight } from "./structures/procgen-ground-light";
import { createProcgenMasonryMaterial } from "./structures/procgen-masonry-material";
import { createEssenceRiftKit, createEssenceRiftTileKit } from "./structures/rift-kit";
import { createShrineKit, createWellKit } from "./structures/well-shrine-kit";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./terrain/deep-floor-material";
import { GroundLights } from "./terrain/ground-lights";
import { TerrainBiomeMap } from "./terrain/terrain-biome-map";
import { TerrainFogField } from "./terrain/terrain-fog-field";
import { createTerrainMaterials } from "./terrain/terrain-material";
import { TerrainVillageMap } from "./terrain/terrain-village-map";
import { nonEmpty } from "@/testing/non-empty";
import { compileWebGLShaders, findRepeatedHeavyCalls } from "./test-utils/compile-webgl-shader";

const meshesOf = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
};

const onPlane = (material: Material): Mesh => new Mesh(new PlaneGeometry(), material);

function terrainMeshes(): Mesh[] {
  const surface = createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights());
  return [surface.land, surface.layer, surface.layerRift, surface.water].map(onPlane);
}

const SWEPT: Record<string, () => Mesh[]> = {
  "terrain/terrain-ground-node.ts": terrainMeshes,
  "terrain/terrain-rift-node.ts": terrainMeshes,
  "effects/endgame/field.ts": terrainMeshes,
  "terrain/deep-floor-material.ts": () => [onPlane(createDeepFloorMaterial(DEEP_FLOOR))],
  "terrain/terrain-fog-field.ts": () => meshesOf(new TerrainFogField().object3d),
  "structures/procgen-ground-light.ts": () => [createGroundLight("#f2a65a", 1.2)],
  "structures/camp-materials.ts": () =>
    [
      createCampGlowMaterial("occupied"),
      createCampGlowMaterial("freed"),
      createCampWarPennantMaterial(),
      createCampSmokeMaterial(),
    ].map(onPlane),
  "structures/procgen-finish.ts": () => [createStoneMaterial(), createTrimMaterial()].map(onPlane),
  "structures/procgen-glow-material.ts": () => [onPlane(createProcgenGlowMaterial(HYPERSTRUCTURE_CHANNEL_GLOW))],
  "structures/procgen-masonry-material.ts": () => [onPlane(createProcgenMasonryMaterial())],
  "structures/hyperstructure-power.ts": () => [onPlane(createHyperstructurePower(2).material)],
  "structures/well-shrine-kit.ts": () => [...meshesOf(createWellKit().scene), ...meshesOf(createShrineKit().scene)],
  "structures/deep-gate-kit.ts": () => aspects.flatMap(({ id }) => meshesOf(createDeepGateKit(id).scene)),
  "structures/rift-kit.ts": () => [
    ...meshesOf(createEssenceRiftKit().scene),
    ...meshesOf(createEssenceRiftTileKit().scene),
  ],
};

describe("heavy shader calls", () => {
  it("finds a looping helper called again with the same arguments, and no call made once or with other arguments", () => {
    const glsl = [
      "float fn3 ( vec2 p, int octaves ) {",
      "\tfloat sum = 0.0;",
      "\tfor ( int i = 0; i < octaves; i ++ ) { sum += sin( p.x ); }",
      "\treturn sum;",
      "}",
      "float fn4 ( float x ) {",
      "\treturn x * 2.0;",
      "}",
      "void main() {",
      "\tfloat a = fn3( ( p * vec2( 1.6 ) ), 4 );",
      "\tif ( a > 0.0 ) { b = fn3( ( p * vec2( 1.6 ) ), 4 ) + fn3( ( p * vec2( 0.4 ) ), 4 ); }",
      "\tfloat c = fn4( a ) + fn4( a );",
      "}",
    ].join("\n");

    expect(findRepeatedHeavyCalls(glsl)).toEqual(["2x fn3( ( p * vec2( 1.6 ) ), 4 )"]);
  });

  it("compiles every material that builds noise without making the same heavy call twice", () => {
    for (const [module, build] of nonEmpty(Object.entries(SWEPT))) {
      for (const mesh of nonEmpty(build())) {
        expect(() => compileWebGLShaders(mesh), `${module} ${mesh.name}`).not.toThrow();
      }
    }
  });
});
