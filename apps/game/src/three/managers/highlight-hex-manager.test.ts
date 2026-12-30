// @vitest-environment jsdom
import { CameraView } from "../scenes/camera-view";
import kitLook from "@/three/constants/kit/look.json";
import { vi } from "vitest";
import { describe, expect, it } from "vitest";
import * as THREE from "three";

vi.mock("@bibliothecadao/eternum", () => {
  const scalar = new Proxy(
    {},
    {
      get: (_, key) => key,
    },
  );

  return new Proxy(
    {
      ActionType: {
        Explore: "Explore",
        Move: "Move",
        Attack: "Attack",
        Help: "Help",
        Build: "Build",
        CreateArmy: "CreateArmy",
      },
      FELT_CENTER: 0,
    } as Record<string, unknown>,
    {
      get: (target, prop) => (prop in target ? target[prop as string] : scalar),
      has: () => true,
    },
  );
});

Object.defineProperty(navigator, "getBattery", {
  configurable: true,
  value: vi.fn(async () => ({ charging: true })),
});

Object.defineProperty(URL, "createObjectURL", {
  configurable: true,
  value: vi.fn(() => "blob:mock"),
});

const { HighlightHexManager } = await import("./highlight-hex-manager");
const { FLAT_TERRAIN_SURFACE } = await import("@/three/terrain/terrain-surface");
const { LAND_EDGE_HEX } = await import("@/tokens");
const gsap = (await import("gsap")).default;

// A hex sits at (col, 0, row), so a drawn instance reads back as the hex it marks.
const gridSpace = {
  positionForHex: (hex: { col: number; row: number }) => new THREE.Vector3(hex.col, 0, hex.row),
  positionForHexInto: (col: number, row: number, out: THREE.Vector3) => out.set(col, 0, row),
  hexForPosition: (point: { x: number; z: number }) => ({ col: point.x, row: point.z }),
};

const step = (col: number, row: number, actionType = "Explore") => ({
  hex: { col, row },
  actionType,
});

const drawnHexes = (manager: InstanceType<typeof HighlightHexManager>, layer = "reach") =>
  manager
    .getDebugState()
    .plates.filter((plate) => plate.layer === layer)
    .map((plate) => `${plate.x},${plate.z}@${plate.scale.toFixed(2)}`)
    .sort();

let animationClock = gsap.ticker.time;
const finishRollIn = () => gsap.updateRoot((animationClock += 10));

describe("HighlightHexManager drawing a selection", () => {
  const select = (descriptors: ReturnType<typeof step>[]) => {
    const scene = new THREE.Scene();
    const manager = new HighlightHexManager(scene, FLAT_TERRAIN_SURFACE, gridSpace);
    manager.highlightHexes(descriptors as never);
    finishRollIn();
    return { scene, manager };
  };

  it("draws every hex of a range far past five hundred, the whole range at full scale within half a second", () => {
    const manager = new HighlightHexManager(new THREE.Scene(), FLAT_TERRAIN_SURFACE, gridSpace);
    const range = Array.from({ length: 3_000 }, (_, index) => step(index % 60, Math.floor(index / 60)));

    manager.highlightHexes(range as never);
    const drawn = drawnHexes(manager);
    expect(drawn).toHaveLength(3_000);
    expect(drawn.filter((plate) => plate.endsWith("@0.01"))).toHaveLength(120);

    gsap.updateRoot((animationClock += 0.2));
    const midway = drawnHexes(manager);
    expect(midway.filter((plate) => plate.endsWith("@0.98")).length).toBeGreaterThan(2_880);
    expect(midway.filter((plate) => plate.endsWith("@0.01")).length).toBeGreaterThan(30);

    gsap.updateRoot((animationClock += 0.3));
    expect(drawnHexes(manager).filter((plate) => !plate.endsWith("@0.98"))).toEqual([]);
  });

  it("edges the land an army is strong and weak on, and clears the edges with the selection", () => {
    const { scene, manager } = select([step(1, 0)]);
    const edgeMeshes = () =>
      scene.children
        .filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.visible)
        .map((mesh) => `#${(mesh.material as THREE.MeshBasicMaterial).color.getHexString()}`)
        .filter((color) => color === LAND_EDGE_HEX.strong || color === LAND_EDGE_HEX.weak);
    expect(edgeMeshes()).toEqual([]);

    manager.highlightHexes([step(1, 0)] as never, [
      { hex: { col: 1, row: 0 }, edge: "strong" },
      { hex: { col: 2, row: 0 }, edge: "weak" },
      { hex: { col: 3, row: 0 }, edge: "weak" },
    ]);
    expect(manager.getDebugState().landEdges).toEqual({ strong: 1, weak: 2 });
    expect(edgeMeshes()).toEqual([LAND_EDGE_HEX.strong, LAND_EDGE_HEX.weak]);

    manager.highlightHexes([]);
    expect(manager.getDebugState().landEdges).toEqual({ strong: 0, weak: 0 });
    expect(edgeMeshes()).toEqual([]);
  });

  it("changes a selection in place: kept hexes stay, a gone hex leaves, a new hex rolls in", () => {
    const { manager } = select([step(1, 0), step(2, 0)]);

    manager.highlightHexes([step(2, 0), step(3, 0)] as never);
    expect(drawnHexes(manager)).toEqual(["2,0@0.98", "3,0@0.01"]);

    finishRollIn();
    expect(drawnHexes(manager)).toEqual(["2,0@0.98", "3,0@0.98"]);
  });

  it("lights travel destinations inside their routes and outlines only the supported army", () => {
    const move = step(4, 0, "Move");
    const help = step(9, 0, "Help");
    const { manager } = select([step(1, 0), step(3, 0), move, help]);
    expect(drawnHexes(manager)).toEqual(["1,0@0.98", "3,0@0.98", "4,0@0.98"]);
    expect(drawnHexes(manager, "frontier")).toEqual(["1,0@0.74", "3,0@0.74"]);
    expect(drawnHexes(manager, "endpoint")).toEqual(["4,0@0.56"]);
    expect(manager.getDebugState().reachEdgeSides).toBe(6);
    manager.setCameraView(CameraView.Close);
    expect(drawnHexes(manager, "frontier")).toEqual(["1,0@0.70", "3,0@0.70"]);
    expect(drawnHexes(manager, "endpoint")).toEqual(["4,0@0.52"]);
    manager.setCameraView(CameraView.Far);
    expect(drawnHexes(manager, "frontier")).toEqual(["1,0@0.84", "3,0@0.84"]);
    expect(drawnHexes(manager, "endpoint")).toEqual(["4,0@0.62"]);
    manager.highlightHexes([{ ...move, via: "shared" }] as never);
    expect(drawnHexes(manager)).toEqual(["4,0@0.94"]);
    expect(drawnHexes(manager, "endpoint")).toEqual([]);
    expect(drawnHexes(manager, "frontier")).toEqual([]);
    expect(manager.getDebugState().reachEdgeSides).toBe(0);
  });

  it("clears every hex when the selection ends", () => {
    const { manager } = select([step(1, 0), step(2, 0, "Explore")]);

    manager.highlightHexes([]);

    expect(drawnHexes(manager)).toEqual([]);
    expect(manager.getDebugState().reachEdgeSides).toBe(0);
  });
});

describe("HighlightHexManager teach highlight", () => {
  const TEACH_RENDER_ORDER = 8;

  const teachMesh = (scene: THREE.Scene) =>
    scene.children.find(
      (child): child is THREE.Mesh => child instanceof THREE.Mesh && child.renderOrder === TEACH_RENDER_ORDER,
    )!;

  it("lights one static non-pulsing hex, coexists with action highlights, and clears on null", () => {
    const terrain = {
      sampleSurface: () => ({ biome: null, height: 0.1, normal: [0, 1, 0] as const }),
      sampleHeight: () => 0.1,
    };
    const scene = new THREE.Scene();
    const manager = new HighlightHexManager(scene, terrain, gridSpace);

    manager.setTeachHex({ col: 4, row: 7 });
    const mesh = teachMesh(scene);
    const material = mesh.material as THREE.MeshBasicMaterial;
    expect(drawnHexes(manager, "teach")).toEqual(["4,7@0.88"]);
    expect(material.depthWrite).toBe(false);

    manager.highlightHexes([step(1, 0)] as never);
    finishRollIn();
    expect(drawnHexes(manager)).toEqual(["1,0@0.98"]);
    expect(drawnHexes(manager, "teach")).toEqual(["4,7@0.88"]);

    manager.highlightHexes([]);
    expect(drawnHexes(manager)).toEqual([]);
    expect(drawnHexes(manager, "teach")).toEqual(["4,7@0.88"]);

    const positions = teachMesh(scene).geometry.getAttribute("position");
    for (let vertex = 0; vertex < positions.count; vertex++) expect(positions.getY(vertex)).toBeGreaterThan(0.1);
    expect(manager.getDebugState().teachCount).toBe(1);

    manager.highlightHexes([step(2, 0)] as never);
    finishRollIn();
    manager.setTeachHex(null);
    expect(drawnHexes(manager, "teach")).toEqual([]);
    expect(drawnHexes(manager)).toEqual(["2,0@0.98"]);
    expect(manager.getDebugState().teachCount).toBe(0);

    manager.dispose();
  });

  it("fills the lesson's plot once with the violet of the kit's primary key", () => {
    const scene = new THREE.Scene();
    const terrain = {
      sampleSurface: () => ({ biome: null, height: 0.1, normal: [0, 1, 0] as const }),
      sampleHeight: () => 0.1,
    };
    const manager = new HighlightHexManager(scene, terrain, gridSpace);
    const violet = new THREE.Color(kitLook.surface.primary.fill).getHex();

    manager.setTeachHex({ col: 4, row: 7 });
    const { geometry, material } = teachMesh(scene) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(drawnHexes(manager, "teach")).toEqual(["4,7@0.88"]);
    expect(new THREE.Color().fromBufferAttribute(geometry.getAttribute("color"), 0).getHex()).toBe(violet);
    expect(material.opacity).toBeCloseTo(0.6, 5);

    const edges = scene.getObjectByName("reach-edges") as THREE.Mesh;
    expect(new THREE.Color().fromBufferAttribute(edges.geometry.getAttribute("color"), 0).getHex()).toBe(violet);

    manager.dispose();
  });

  it("leaves a tile to its order's own colour while an army is picked, and lights it again after", () => {
    const scene = new THREE.Scene();
    const manager = new HighlightHexManager(scene, FLAT_TERRAIN_SURFACE, gridSpace);
    const edgeColours = () => {
      const colours = (scene.getObjectByName("reach-edges") as THREE.Mesh).geometry.getAttribute("color");
      return new Set(
        Array.from({ length: colours.count }, (_, at) => new THREE.Color().fromBufferAttribute(colours, at).getHex()),
      );
    };
    const violet = new THREE.Color(kitLook.surface.primary.fill).getHex();
    manager.setTeachHex({ col: 4, row: 7 });
    manager.highlightHexes([step(4, 7, "Attack")] as never);
    expect(drawnHexes(manager, "teach")).toEqual([]);
    expect(edgeColours()).not.toContain(violet);

    manager.highlightHexes([]);
    expect(drawnHexes(manager, "teach")).toEqual(["4,7@0.88"]);
    expect(edgeColours()).toContain(violet);
    manager.dispose();
  });
});
