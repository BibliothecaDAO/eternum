import { aspects } from "@bibliothecadao/types";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Material, type Object3D } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";

import { LandRevealRing } from "./effects/endgame/land-reveal-ring";
import {
  createCampGlowMaterial,
  createCampSmokeMaterial,
  createCampWarPennantMaterial,
} from "./structures/camp-materials";
import { createRiggedBeastLayerMaterial } from "./structures/beast-layer-material";
import { createDeepGateKit } from "./structures/deep-gate-kit";
import { createHyperstructurePower } from "./structures/hyperstructure-power";
import { layCarpet, stainedGlass } from "./launcher/hall";
import { createStoneMaterial, createTrimMaterial } from "./structures/procgen-finish";
import { createProcgenGlowMaterial, HYPERSTRUCTURE_CHANNEL_GLOW } from "./structures/procgen-glow-material";
import { createGroundLight } from "./structures/procgen-ground-light";
import { createProcgenMasonryMaterial } from "./structures/procgen-masonry-material";
import { createEssenceRiftKit, createEssenceRiftTileKit } from "./structures/rift-kit";
import { RuinModel } from "./structures/ruin-model";
import { createShrineKit, createWellKit } from "./structures/well-shrine-kit";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./terrain/deep-floor-material";
import { GroundLights } from "./terrain/ground-lights";
import { TerrainBiomeMap } from "./terrain/terrain-biome-map";
import { TerrainFogField } from "./terrain/terrain-fog-field";
import { createTerrainMaterials } from "./terrain/terrain-material";
import { TerrainVillageMap } from "./terrain/terrain-village-map";
import { nonEmpty } from "@/testing/non-empty";
import {
  compileWebGLShaders,
  findRepeatedHeavyCalls,
  findUnbranchedHeavyCalls,
} from "./test-utils/compile-webgl-shader";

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

const ruinMist = (): Mesh[] => {
  const scene = new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const ruin = new RuinModel({ scene, animations: [] } as unknown as GLTF, 1);
  return [ruin.group.getObjectByName("Ruin ground mist") as Mesh];
};

const SWEPT = {
  "terrain/terrain-ground-node.ts": terrainMeshes,
  "terrain/terrain-rift-node.ts": terrainMeshes,
  "effects/endgame/field.ts": terrainMeshes,
  "effects/endgame/land-reveal-ring.ts": () => [new LandRevealRing().mesh],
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
  "structures/beast-layer-material.ts": () =>
    [
      createRiggedBeastLayerMaterial(new MeshStandardMaterial(), 2),
      createRiggedBeastLayerMaterial(new MeshStandardMaterial(), 3),
    ].map(onPlane),
  "structures/ruin-model.ts": ruinMist,
  "launcher/hall.ts": () => [stainedGlass(1, 2, ["#ffd37a", "#49d2c0", "#fff4cf"], 1), layCarpet()],
} satisfies Record<string, () => Mesh[]>;

const UNBRANCHED_HEAVY_CALL_BUDGET: Record<keyof typeof SWEPT, number> = {
  "terrain/terrain-ground-node.ts": 1,
  "terrain/terrain-rift-node.ts": 1,
  "effects/endgame/field.ts": 1,
  "effects/endgame/land-reveal-ring.ts": 1,
  "terrain/deep-floor-material.ts": 0,
  "terrain/terrain-fog-field.ts": 0,
  "structures/procgen-ground-light.ts": 2,
  "structures/camp-materials.ts": 1,
  "structures/procgen-finish.ts": 2,
  "structures/procgen-glow-material.ts": 1,
  "structures/procgen-masonry-material.ts": 2,
  "structures/hyperstructure-power.ts": 1,
  "structures/well-shrine-kit.ts": 2,
  "structures/deep-gate-kit.ts": 2,
  "structures/rift-kit.ts": 1,
  "structures/beast-layer-material.ts": 1,
  "structures/ruin-model.ts": 2,
  "launcher/hall.ts": 1,
};

const mostUnbranchedHeavyCalls = (build: () => Mesh[]) =>
  Math.max(...build().map((mesh) => findUnbranchedHeavyCalls(compileWebGLShaders(mesh).fragmentShader).length));

describe("heavy shader calls", () => {
  it("finds the heavy calls a fragment makes outside every branch, and none it makes only inside one", () => {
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
      "\tfloat a = fn3( p, 4 ) + fn4( 1.0 );",
      "\tif ( u > 0.5 ) { a += fn3( p * 2.0, 4 ); } else { a += fn3( p * 3.0, 2 ); }",
      "\tfloat b = afn3( a ) + fn3( p * 4.0, 1 );",
      "}",
    ].join("\n");

    expect(findUnbranchedHeavyCalls(glsl)).toEqual(["fn3", "fn3"]);
  });

  it("keeps the heavy calls each swept shader makes on every pixel within its budget", () => {
    const made = Object.fromEntries(
      Object.entries(SWEPT).map(([module, build]) => [module, mostUnbranchedHeavyCalls(build)]),
    );

    expect(made).toEqual(UNBRANCHED_HEAVY_CALL_BUDGET);
  });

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
