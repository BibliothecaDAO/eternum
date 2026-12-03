import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Mesh, PlaneGeometry, type Material, type Object3D } from "three";
import { describe, expect, it } from "vitest";

import {
  createCampGlowMaterial,
  createCampSmokeMaterial,
  createCampWarPennantMaterial,
} from "./structures/camp-materials";
import { createHyperstructurePower } from "./structures/hyperstructure-power";
import { createStoneMaterial, createTrimMaterial } from "./structures/procgen-finish";
import { createProcgenGlowMaterial, HYPERSTRUCTURE_CHANNEL_GLOW } from "./structures/procgen-glow-material";
import { createGroundLight } from "./structures/procgen-ground-light";
import { createProcgenMasonryMaterial } from "./structures/procgen-masonry-material";
import { createShrineKit, createWellKit } from "./structures/well-shrine-kit";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./terrain/deep-floor-material";
import { GroundLights } from "./terrain/ground-lights";
import { TerrainBiomeMap } from "./terrain/terrain-biome-map";
import { TerrainFogField } from "./terrain/terrain-fog-field";
import { createTerrainMaterials } from "./terrain/terrain-material";
import { TerrainVillageMap } from "./terrain/terrain-village-map";
import { compileWebGLShaders, findRepeatedHeavyCalls } from "./test-utils/compile-webgl-shader";

const THREE_DIR = import.meta.dirname;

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
};

const COMPILED_BY_THEIR_OWN_TESTS = [
  "structures/deep-gate-kit.ts",
  "structures/rift-kit.ts",
  "structures/spire-kit.ts",
];

const NOT_YET_SWEPT_CAP = 6;

const NOT_YET_SWEPT = [
  "debug/lab-sky.ts",
  "effects/endgame/presentation.ts",
  "effects/endgame/spire-event.ts",
  "structures/frontier-model.ts",
  "structures/rigged-beast-vfx.ts",
  "terrain/terrain-fog-reveal.ts",
];

function modulesBuildingNoise(): string[] {
  return readdirSync(THREE_DIR, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => /\bmx_(noise|fractal|worley|cell)\w*\s*[,}]/.test(readFileSync(join(THREE_DIR, file), "utf8")))
    .sort();
}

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
    for (const [module, build] of Object.entries(SWEPT)) {
      for (const mesh of build()) {
        expect(() => compileWebGLShaders(mesh), `${module} ${mesh.name}`).not.toThrow();
      }
    }
  });

  it("has every module that builds noise either swept here, compiled by its own test, or named as not yet swept", () => {
    const accounted = new Set([...Object.keys(SWEPT), ...COMPILED_BY_THEIR_OWN_TESTS, ...NOT_YET_SWEPT]);

    expect(modulesBuildingNoise().filter((module) => !accounted.has(module))).toEqual([]);
  });

  it("holds the not-yet-swept list to modules that still build noise, never longer than the six it started with", () => {
    const building = new Set(modulesBuildingNoise());

    expect(NOT_YET_SWEPT.length).toBeLessThanOrEqual(NOT_YET_SWEPT_CAP);
    expect(NOT_YET_SWEPT.filter((module) => !building.has(module))).toEqual([]);
  });

  it("counts a module as compiled by its own test only when that test compiles shaders", () => {
    const compilesShaders = (module: string) =>
      /compileWebGL(Shaders|FragmentShader)\(/.test(
        readFileSync(join(THREE_DIR, module.replace(/\.ts$/, ".test.ts")), "utf8"),
      );

    expect(COMPILED_BY_THEIR_OWN_TESTS.filter((module) => !compilesShaders(module))).toEqual([]);
  });
});
