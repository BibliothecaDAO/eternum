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

describe("WebGL fallback terrain fragment shaders", () => {
  it("index uniform arrays with integer expressions in surface, layer and Deep terrain shaders", () => {
    const biomeMap = new TerrainBiomeMap();
    const lights = new GroundLights();
    const surface = createTerrainMaterials(biomeMap.texture, new TerrainVillageMap().texture, lights);
    const deep = createDeepFloorMaterial(DEEP_FLOOR);

    try {
      const surfaceGlsl = compileWebGLFragmentShader(surface.land);
      expect(surfaceGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(findFloatArrayIndices(surfaceGlsl)).toEqual([]);

      const layerGlsl = compileWebGLFragmentShader(surface.layer);
      expect(layerGlsl).toMatch(/\bbuffer\d+\s*\[/);
      expect(findFloatArrayIndices(layerGlsl)).toEqual([]);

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
