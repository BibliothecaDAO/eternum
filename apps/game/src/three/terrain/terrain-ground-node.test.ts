import { TerrainVillageMap } from "./terrain-village-map";
import { vec2 } from "three/tsl";
import { afterEach, describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { evaluateTsl } from "@/testing/terrain/tsl-evaluate";
import {
  compileWebGLFragmentShader,
  countUnbranchedTexelReads,
  findFloatArrayIndices,
} from "../test-utils/compile-webgl-shader";
import { BACKEND_LOOKS } from "../backend-looks";
import { settleGraphics } from "../render-profile";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./deep-floor-material";
import { GroundLights } from "./ground-lights";
import { groundNoise, groundNoiseWithLean, noiseOver } from "./ground-noise";
import { tufts } from "./ground-tufts";
import { TerrainBiomeMap } from "./terrain-biome-map";
import { createTerrainMaterials } from "./terrain-material";

const COMPUTER = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false };

afterEach(() => void settleGraphics(COMPUTER));

describe("WebGL fallback terrain fragment shaders", () => {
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

  it("reads a pixel's own hex on every pixel, and its neighbours and the village only inside a branch", () => {
    const biomeMap = new TerrainBiomeMap();
    const { land, layer, layerRift } = createTerrainMaterials(
      biomeMap.texture,
      new TerrainVillageMap(),
      new GroundLights(),
    );

    const everyPixelReads = [land, layer, layerRift].map(compileWebGLFragmentShader).map(countUnbranchedTexelReads);

    expect(everyPixelReads).toEqual([1, 1, 1]);
  });

  it("paints a wild land without the village streets and the rift it can never hold, and the rest as on the map", () => {
    const grounds = (["land", "wildLand"] as const).map((land) =>
      createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights(), {
        tuftRelief: 0.022,
        water: null,
        land,
      }),
    );
    const [map, wild] = grounds.map(({ land }) => compileWebGLFragmentShader(land));
    const readings = (shader: string) => shader.match(/= \w+\( [^;]*, 1\.0, 1 \);/g) ?? [];
    const biomeReads = (shader: string) => shader.match(/texelFetch\(/g) ?? [];

    expect(readings(map!)).toHaveLength(6);
    expect(readings(wild!)).toHaveLength(3);
    expect(biomeReads(map!).length - biomeReads(wild!).length).toBe(2);
  });

  it("keeps every patch of the ground where three's own noise puts it", () => {
    const THREES_NOISE = [
      [0.3, 0.7, 0.040744],
      [-12.4, 5.6, -0.128615],
      [101.25, -77.5, 0.008561],
      [-200.1, -31.9, -0.185034],
      [250.3, -250.6, 0.115626],
      [373.7, 0.7, 0.22849],
      [-1210.4, 805.2, -0.520674],
    ] as const;
    for (const [x, z, height] of nonEmpty(THREES_NOISE))
      expect(evaluateTsl(groundNoise(vec2(x, z)))[0]).toBeCloseTo(height, 5);
  });

  it("paints the same noise and lean for Low as the ground works out, and joins it without a seam", () => {
    for (const [x, z] of [
      [0.3, 0.7],
      [12.4, 5.6],
      [30.1, 29.85],
    ] as const) {
      const { height, lean } = groundNoiseWithLean(vec2(x, z));
      const [painted, east, north] = noiseOver(x, z, 32);
      expect(painted).toBeCloseTo(evaluateTsl(height)[0]!, 5);
      expect([east, north].map((one) => one.toFixed(4))).toEqual(evaluateTsl(lean).map((one) => one.toFixed(4)));
      expect(noiseOver(x + 32, z - 32, 32)[0]).toBeCloseTo(painted, 5);
    }
    expect(noiseOver(31.999, 7.5, 32)[0]).toBeCloseTo(noiseOver(0, 7.5, 32)[0], 2);
  });

  it("works out no noise and no shine for a pixel of Low's ground", () => {
    settleGraphics({ ...COMPUTER, isPhone: true, memoryGb: 2 });
    const { land } = createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights());

    const shader = compileWebGLFragmentShader(land);
    expect(shader).not.toContain("groundNoiseWithLean");
    expect(shader).not.toContain("directSpecular");
  });

  it("leans the grass exactly the way its height rises, everywhere on the ground", () => {
    const REACH = 1e-5;
    const heightAt = (x: number, z: number) => evaluateTsl(tufts(vec2(x, z)).height)[0]!;
    const heights = Array.from({ length: 60 }, (_, index) => {
      const [x, z] = [Math.sin((index + 1) * 12.9) * 60, Math.cos((index + 1) * 7.3) * 60];
      const [east, north] = evaluateTsl(tufts(vec2(x, z)).slope);
      expect(east).toBeCloseTo((heightAt(x + REACH, z) - heightAt(x - REACH, z)) / (2 * REACH), 3);
      expect(north).toBeCloseTo((heightAt(x, z + REACH) - heightAt(x, z - REACH)) / (2 * REACH), 3);
      return heightAt(x, z);
    });
    expect(Math.min(...heights)).toBeLessThan(0.2);
    expect(Math.max(...heights)).toBeGreaterThan(0.8);
  });

  it("reads each noise of the grass once, not three times", () => {
    const { land } = createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights());

    const fineTuftReadings = compileWebGLFragmentShader(land).match(/groundNoiseWithLean\([^;]*?\b7\.4\b/g);

    expect(fineTuftReadings).toHaveLength(1);
  });
});
