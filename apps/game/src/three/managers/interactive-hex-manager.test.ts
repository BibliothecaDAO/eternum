// @vitest-environment jsdom
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";

import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import { InteractiveHexManager } from "./interactive-hex-manager";
import { BiomeType } from "@bibliothecadao/types";
import { setWorldOrigin } from "../world-origin";
import { WORLD_HEX_SPACE } from "../utils/utils";
import { requireBiomeColor } from "./biome-colors";

const slopedGround = (rise: number): TerrainSurface => ({
  sampleSurface: (x, z) => ({ biome: null, height: rise * (x + 2 * z), normal: [0, 1, 0] as const }),
  sampleHeight: (x, z) => rise * (x + 2 * z),
});
const AT_ORIGIN = {
  positionForHex: () => new THREE.Vector3(),
  positionForHexInto: (_col: number, _row: number, out: THREE.Vector3) => out.set(0, 0, 0),
  hexForPosition: () => ({ col: 0, row: 0 }),
};

const bandOf = (scene: THREE.Scene) =>
  scene.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.visible)?.geometry;

const drawnPlot = (ground: TerrainSurface) => {
  const scene = new THREE.Scene();
  const manager = new InteractiveHexManager(scene, ground, AT_ORIGIN as never);
  manager.applyPlotLook(BiomeType.Grassland);
  manager.addHex({ col: 0, row: 0 });
  manager.renderAllHexes();
  return { scene, manager };
};

describe("a buildable hex's band", () => {
  it("draws a distinct edge against every ground tone", () => {
    const { scene, manager } = drawnPlot(slopedGround(0));
    const faint = [];
    for (const biome of Object.values(BiomeType)) {
      manager.applyPlotLook(biome);
      manager.renderAllHexes();
      const colors = bandOf(scene)!.getAttribute("color");
      const edge = colors.count - 1;
      const ground = new THREE.Color(requireBiomeColor(biome));
      const rim = ground
        .clone()
        .lerp(new THREE.Color(colors.getX(edge), colors.getY(edge), colors.getZ(edge)), colors.getW(edge));
      const luminance = ({ r, g, b }: THREE.Color) => r * 0.2126 + g * 0.7152 + b * 0.0722;
      const contrast = (luminance(rim) + 0.05) / (luminance(ground) + 0.05);
      if (Math.max(contrast, 1 / contrast) < 2) faint.push(biome);
    }
    expect(faint).toEqual([]);
  });

  it("expands the same open plot mark to its boundary only while placing", () => {
    const { scene, manager } = drawnPlot(slopedGround(0));
    const radius = () => {
      const band = bandOf(scene)!;
      band.computeBoundingSphere();
      return band.boundingSphere!.radius;
    };
    const color = bandOf(scene)!.getAttribute("color");
    expect(color.getW(0)).toBeCloseTo(0.45);
    expect(color.getW(color.count - 1)).toBeCloseTo(0.95);
    expect(radius()).toBeCloseTo(0.32);
    manager.applyPlotLook(BiomeType.Grassland, true);
    manager.renderAllHexes();
    expect(radius()).toBeCloseTo(0.965);
    manager.applyPlotLook(BiomeType.Grassland);
    manager.renderAllHexes();
    expect(radius()).toBeCloseTo(0.32);
  });
  it("leaves a plot a building stands on bare, still a plot to tap, and draws it again once the building goes", () => {
    const { scene, manager } = drawnPlot(slopedGround(0));
    const drawn = bandOf(scene)!.getAttribute("position").count;

    manager.setBandBare({ col: 0, row: 0 }, true);
    manager.renderAllHexes();
    expect(bandOf(scene)).toBeUndefined();
    expect(manager.isHexInteractive({ col: 0, row: 0 })).toBe(true);

    manager.setBandBare({ col: 0, row: 0 }, false);
    manager.renderAllHexes();
    expect(bandOf(scene)!.getAttribute("position").count).toBe(drawn);
  });

  it("leaves a lit plot to its light alone, and draws its band again once the light goes", () => {
    const { scene, manager } = drawnPlot(slopedGround(0));
    const drawn = bandOf(scene)!.getAttribute("position").count;

    manager.leaveToLight([{ col: 0, row: 0 }]);
    expect(bandOf(scene)).toBeUndefined();
    expect(manager.isHexInteractive({ col: 0, row: 0 })).toBe(true);

    manager.leaveToLight([]);
    expect(bandOf(scene)!.getAttribute("position").count).toBe(drawn);
  });

  it("draws no band where its surface is hidden, as on the world map, and still picks its hexes", () => {
    const scene = new THREE.Scene();
    const manager = new InteractiveHexManager(scene, slopedGround(0.2), AT_ORIGIN as never);
    manager.setSurfaceVisibility(false);
    manager.addHex({ col: 0, row: 0 });
    manager.renderAllHexes();
    expect(bandOf(scene)).toBeUndefined();
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -1, 0));
    expect(manager.pick(raycaster)?.hexCoords).toEqual({ col: 0, row: 0 });
  });
});

const LAST_HOME_AT_THE_LARGEST_OFFSET = { col: 3_220_958_164, row: -1_000 };

describe("a tile of the world map", () => {
  afterEach(() => setWorldOrigin({ col: 0, row: 0 }));

  it("is tapped as itself at the home furthest from the map's centre", () => {
    const home = LAST_HOME_AT_THE_LARGEST_OFFSET;
    setWorldOrigin(home);
    const manager = new InteractiveHexManager(new THREE.Scene(), slopedGround(0));
    manager.setSurfaceVisibility(false);
    manager.addHex(home);
    manager.updateVisibleHexes(home.row, home.col, 48, 48);

    const { x, z } = WORLD_HEX_SPACE.positionForHex(home);
    const tap = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
    expect(manager.pick(tap)?.hexCoords).toEqual(home);
  });
});
