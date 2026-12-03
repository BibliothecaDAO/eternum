import { BiomeType } from "@bibliothecadao/types/terrain";
import { TerrainVillageMap } from "./terrain-village-map";
import { Color } from "three";
import { describe, expect, it } from "vitest";

import { compileWebGLFragmentShader, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./deep-floor-material";
import { GroundLights } from "./ground-lights";
import { TerrainBiomeMap } from "./terrain-biome-map";
import { createTerrainMaterials } from "./terrain-material";
import { TERRAIN_BIOME_DESCRIPTORS, terrainBiomeTones } from "./terrain-palette";

const fractalNoiseCalls = (glsl: string): number => {
  const name = /(\w+)\s*\(\s*vec2\s+\w+\s*,\s*int\s+octaves\b/.exec(glsl)?.[1];
  if (!name) throw new Error("the shader builds no fractal noise");
  return glsl.split(`${name}(`).length - 1;
};

describe("WebGL fallback terrain fragment shaders", () => {
  it("builds each fractal noise of the ground once per pixel, not once for every neighbouring hex it weighs", () => {
    const biomeMap = new TerrainBiomeMap();
    const lights = new GroundLights();
    const surface = createTerrainMaterials(biomeMap.texture, new TerrainVillageMap(), lights);

    try {
      expect(fractalNoiseCalls(compileWebGLFragmentShader(surface.land))).toBeLessThanOrEqual(6);
      expect(fractalNoiseCalls(compileWebGLFragmentShader(surface.layer))).toBeLessThanOrEqual(6);
    } finally {
      surface.land.dispose();
      surface.layer.dispose();
      surface.water.dispose();
      biomeMap.dispose();
      lights.dispose();
    }
  });

  it("index uniform arrays with integer expressions in surface and layer terrain shaders, and compile the Deep floor", () => {
    const biomeMap = new TerrainBiomeMap();
    const lights = new GroundLights();
    const surface = createTerrainMaterials(biomeMap.texture, new TerrainVillageMap(), lights);
    const deep = createDeepFloorMaterial(DEEP_FLOOR);

    try {
      const surfaceGlsl = compileWebGLFragmentShader(surface.land);
      expect(findFloatArrayIndices(surfaceGlsl)).toEqual([]);

      const layerGlsl = compileWebGLFragmentShader(surface.layer);
      expect(findFloatArrayIndices(layerGlsl)).toEqual([]);

      const deepGlsl = compileWebGLFragmentShader(deep);
      expect(deepGlsl.length).toBeGreaterThan(0);

      expect(
        findFloatArrayIndices(
          "layout( std140 ) uniform NodeBuffer_object_0 {\n\tvec4 nodeUniform3[16];\n};\nuniform object { vec3 tint; vec2 nodeUniform5[4]; vec4 nodeUniform7[ 2 ]; };\n" +
            "float nodeVar0; float customIdx = 1.0; int okIdx; float local[3];\n" +
            "vec4 a = nodeUniform3[nodeVar0] + nodeUniform7[ okIdx ]; vec2 b = nodeUniform5[customIdx]; float c = local[nodeVar0];",
        ),
      ).toEqual(["nodeUniform3[nodeVar0]", "nodeUniform5[customIdx]"]);
      expect(() => findFloatArrayIndices("float nodeVar0; float local[3]; float c = local[nodeVar0];")).toThrow();
    } finally {
      surface.land.dispose();
      surface.layer.dispose();
      surface.water.dispose();
      deep.dispose();
      biomeMap.dispose();
      lights.dispose();
    }
  });

  it("derives every biome descriptor's primary and secondary ground paint from the same single-source tones table", () => {
    for (const biome of Object.values(BiomeType)) {
      const descriptor = TERRAIN_BIOME_DESCRIPTORS[biome];
      const tones = terrainBiomeTones(biome);
      expect(new Color(descriptor.primary).getHexString(), biome).toBe(tones.body.getHexString());
      expect(new Color(descriptor.secondary).getHexString(), biome).toBe(tones.shadow.getHexString());
    }
  });
});
