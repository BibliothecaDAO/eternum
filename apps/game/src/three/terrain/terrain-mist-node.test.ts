import { LAYER_PLACES } from "@bibliothecadao/types";
import { float, mix, positionWorld, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { describe, expect, it } from "vitest";

import { compileWebGLFragmentShader, findFloatArrayIndices } from "../test-utils/compile-webgl-shader";
import {
  DEEP_MIST,
  layerFloorAir,
  MIST_LOOKS,
  mistColour,
  mistColourOf,
  showMistOf,
  type MistPlace,
} from "./terrain-mist-node";

describe("terrain mist node", () => {
  it("defines distinct mist looks for every layer without mist motes", () => {
    const undergroundPlaces = Object.values(LAYER_PLACES).filter(
      (place): place is NonNullable<typeof place> => place !== null,
    );
    const places: MistPlace[] = ["surface", ...undergroundPlaces];
    expect(Object.keys(MIST_LOOKS).sort()).toEqual([...places].sort());

    expect(new Set(places.map((place) => MIST_LOOKS[place].deep)).size).toBe(places.length);
    expect(new Set(places.map((place) => MIST_LOOKS[place].top)).size).toBe(places.length);
    expect(new Set(places.map((place) => MIST_LOOKS[place].light)).size).toBe(places.length);
    expect(new Set(places.map((place) => MIST_LOOKS[place].rim)).size).toBe(places.length);
    expect(MIST_LOOKS.surface.density).toBe(0);

    try {
      for (const place of places) {
        const look = MIST_LOOKS[place];
        expect("motes" in look).toBe(false);
        expect(mistColourOf(look.deep).getHexString()).toBe(look.deep.slice(1).toLowerCase());
        expect(mistColourOf(look.top).getHexString()).toBe(look.top.slice(1).toLowerCase());
        expect(mistColourOf(look.light).getHexString()).toBe(look.light.slice(1).toLowerCase());
        expect(mistColourOf(look.rim).getHexString()).toBe(look.rim.slice(1).toLowerCase());
        if (place !== "surface") expect(look.density).toBeGreaterThan(0);
        showMistOf(place);
      }
    } finally {
      showMistOf("surface");
    }

    expect(Object.keys(DEEP_MIST).sort()).toEqual([
      "deep",
      "density",
      "drift",
      "farStart",
      "flash",
      "light",
      "rim",
      "scale",
      "top",
    ]);
  });

  it("compiles mistColour without per-cell mote hashes or dot grids while keeping mist body, veins, rim, and floor air", () => {
    const mistMaterial = new MeshBasicNodeMaterial();
    mistMaterial.colorNode = mistColour(float(0.5), DEEP_MIST);
    const airMaterial = new MeshBasicNodeMaterial();
    const floorAir = layerFloorAir(positionWorld.xz, DEEP_MIST);
    airMaterial.colorNode = mix(vec3(0), floorAir.colour, floorAir.sheets.add(floorAir.haze).min(1)).add(
      floorAir.flash,
    );

    try {
      const mistGlsl = compileWebGLFragmentShader(mistMaterial);
      expect(findFloatArrayIndices(mistGlsl)).toEqual([]);
      expect(mistGlsl).toContain("textureLod(");
      expect(mistGlsl).toContain("sin(");
      expect(mistGlsl).toContain("pow(");
      expect(mistGlsl).toContain("fwidth(");
      expect(mistGlsl.match(/\bvec3\s+nodeUniform\d+;/g)).toHaveLength(4);
      expect(mistGlsl).not.toMatch(/\bfract\s*\(|\buint\s*\(/);

      const airGlsl = compileWebGLFragmentShader(airMaterial);
      expect(findFloatArrayIndices(airGlsl)).toEqual([]);
      expect(floorAir.colour).toBe(DEEP_MIST.top);
      expect(airGlsl.match(/\bvec3\s+nodeUniform\d+;/g)).toHaveLength(3);
    } finally {
      mistMaterial.dispose();
      airMaterial.dispose();
    }
  });
});
