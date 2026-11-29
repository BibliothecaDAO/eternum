import { BiomeType } from "@bibliothecadao/types/terrain";
import { Color } from "three";
import { describe, expect, it } from "vitest";

import { compileWebGLFragmentShader, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./deep-floor-material";
import { GroundLights } from "./ground-lights";
import { createLayerFloorMaterial } from "./layer-floor-material";
import { TerrainBiomeMap } from "./terrain-biome-map";
import { createTerrainMaterials } from "./terrain-material";
import { TERRAIN_BIOME_DESCRIPTORS, terrainBiomeTones } from "./terrain-palette";

describe("WebGL fallback terrain fragment shaders", () => {
  it("index uniform arrays with integer expressions in surface, layer and Deep terrain shaders", () => {
    const biomeMap = new TerrainBiomeMap();
    const lights = new GroundLights();
    const surface = createTerrainMaterials(biomeMap.texture, lights);
    const veil = createLayerFloorMaterial(1, biomeMap.texture);
    const hollow = createLayerFloorMaterial(2, biomeMap.texture);
    const deep = createDeepFloorMaterial(DEEP_FLOOR);

    try {
      const surfaceGlsl = compileWebGLFragmentShader(surface.land);
      expect(surfaceGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(findFloatArrayIndices(surfaceGlsl)).toEqual([]);

      const veilGlsl = compileWebGLFragmentShader(veil);
      expect(veilGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(findFloatArrayIndices(veilGlsl)).toEqual([]);

      const hollowGlsl = compileWebGLFragmentShader(hollow);
      expect(hollowGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(findFloatArrayIndices(hollowGlsl)).toEqual([]);

      const deepGlsl = compileWebGLFragmentShader(deep);
      expect(deepGlsl.length).toBeGreaterThan(0);
      expect(findFloatArrayIndices(deepGlsl)).toEqual([]);

      expect(
        findFloatArrayIndices(
          "float nodeVar0; float customIdx = 1.0; int okIdx; vec3 a = buffer0[nodeVar0] + buffer1[customIdx] + buffer2[okIdx];",
        ),
      ).toEqual(["buffer0[nodeVar0]", "buffer1[customIdx]"]);
    } finally {
      surface.land.dispose();
      surface.water.dispose();
      veil.dispose();
      hollow.dispose();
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
