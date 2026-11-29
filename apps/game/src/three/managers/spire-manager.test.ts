// @vitest-environment jsdom
import { TileOccupier } from "@bibliothecadao/types";
import { Group, Matrix4, PerspectiveCamera, Scene, SphereGeometry } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { describe, expect, it, vi } from "vitest";
import { getWorldPositionForHex } from "../utils";

const { placed, placedByLayer, createSpireKit } = vi.hoisted(() => ({
  placed: [] as boolean[],
  placedByLayer: [] as Array<{ layer: string; dormant: boolean; x: number; z: number }>,
  createSpireKit: vi.fn((layer = "surface") => ({ layer })),
}));
vi.mock("../structures/spire-kit", () => ({ createSpireKit }));
vi.mock("@/three/map-layer", () => ({ activeMapLayer: () => false }));
vi.mock("@/hooks/store/use-ui-store", () => ({ useUIStore: { subscribe: () => () => {} } }));
vi.mock("@/ui/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ui/config")>()),
  FELT_CENTER: () => 0,
}));
vi.mock("../structures/spire-model", () => ({
  SpireModel: class {
    readonly layer: string;
    group = new Group();
    labelHeight = 2;
    orbGeometry = new SphereGeometry(1);
    constructor(kit: { layer?: string }) {
      this.layer = kit?.layer ?? "surface";
    }
    setOrbScale = () => {};
    getOrbTransform = () => false;
    placeSpire = (_index: number, matrix: Matrix4, dormant: boolean) => {
      placed.push(dormant);
      placedByLayer.push({ layer: this.layer, dormant, x: matrix.elements[12], z: matrix.elements[14] });
    };
    setCount = () => {};
    needsUpdate = () => {};
    dispose = () => {};
    updateAnimations = () => {};
  },
}));

import { endgameFrame } from "../effects/endgame/sequence";
import { SpireManager } from "./spire-manager";
import { markWorldInteractive } from "@/game-entry/world-interactive";

// These spires stand in a game whose first view is up: their models load at once.
markWorldInteractive();

const tile = (col: number, occupierType: number) => ({ hexCoords: { col, row: 0 }, occupierType });

describe("spires on the map", () => {
  it("names a working spire over its model and leaves a dormant one unlabelled, as scenery", async () => {
    const projection = {
      getTiles: () => [tile(1, TileOccupier.Spire), tile(2, TileOccupier.DormantSpire)],
      subscribeTiles: () => () => {},
    };
    const labels = new Group();
    const manager = new SpireManager(new Scene(), projection as never, labels);
    await manager.prepare();
    expect(placed.slice(0, 2)).toEqual([false, true]);
    const names = labels.children.map((label) => (label as CSS2DObject).element.textContent);
    expect(names).toEqual(["Spire"]);
    manager.destroy();
  });

  it("asks for no spire model in a game with no spire until its end nears, then loads it once", async () => {
    createSpireKit.mockClear();
    const projection = { getTiles: () => [tile(1, TileOccupier.None)], subscribeTiles: () => () => {} };
    const manager = new SpireManager(new Scene(), projection as never, new Group());
    await manager.prepare();
    manager.advanceGameEnd(endgameFrame(null), 0.016, new PerspectiveCamera(), null);
    expect(createSpireKit).not.toHaveBeenCalled();

    manager.prepareGameEnd();
    manager.prepareGameEnd();
    await manager.prepare();
    expect(createSpireKit).toHaveBeenCalledTimes(2);
    manager.destroy();
  });

  it("loads the veil's model when the game has ended, opened late or before its end neared", async () => {
    createSpireKit.mockClear();
    const projection = { getTiles: () => [], subscribeTiles: () => () => {} };
    const manager = new SpireManager(new Scene(), projection as never, new Group());
    manager.advanceGameEnd(endgameFrame(9), 0, new PerspectiveCamera(), null);
    await manager.prepare();
    expect(createSpireKit).toHaveBeenCalledTimes(2);
    manager.destroy();
  });

  it("compiles the main spire model through compilePipelines before attaching it to the scene", async () => {
    createSpireKit.mockClear();
    const projection = {
      getTiles: () => [tile(1, TileOccupier.Spire)],
      subscribeTiles: () => () => {},
    };
    const scene = new Scene();
    const release: Array<() => void> = [];
    const compilePipelines = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release.push(resolve);
        }),
    );

    const manager = new SpireManager(scene, projection as never, new Group(), undefined, undefined, compilePipelines);
    await vi.waitFor(() => expect(compilePipelines).toHaveBeenCalledOnce());
    expect(scene.children).toHaveLength(0);

    release.shift()!();
    await vi.waitFor(() => expect(scene.children).toHaveLength(1));
    await vi.waitFor(() => expect(release.length).toBeGreaterThanOrEqual(1));
    release.splice(0).forEach((resolve) => resolve());
    await manager.prepare();
    manager.destroy();
  });

  it("routes Surface, Veil, and Hollow spires to their layer variants without duplicating endgame or creating Deep", async () => {
    createSpireKit.mockReset();
    createSpireKit.mockImplementation((layer = "surface") => ({ layer }));
    placedByLayer.length = 0;
    const projection = {
      getTiles: () => [
        { hexCoords: { col: 1, row: 0 }, occupierType: TileOccupier.Spire },
        { hexCoords: { col: 2, row: 10 }, occupierType: TileOccupier.Spire },
        { hexCoords: { col: 3, row: 20 }, occupierType: TileOccupier.Spire },
        { hexCoords: { col: 4, row: 30 }, occupierType: TileOccupier.Spire },
      ],
      subscribeTiles: () => () => {},
    };
    const scene = new Scene();
    const labels = new Group();
    const manager = new SpireManager(
      scene,
      projection as never,
      labels,
      undefined,
      undefined,
      undefined,
      null,
      ({ row }) => Math.floor(row / 10),
    );
    await manager.prepare();
    const requestedLayers = createSpireKit.mock.calls.map(([layer]) => layer);
    expect([...requestedLayers].sort()).toEqual(["hollow", "surface", "surface", "veil"]);

    const expectPlacedAt = (hex: { col: number; row: number }, expectedLayer: string) => {
      const world = getWorldPositionForHex(hex);
      const matches = placedByLayer.filter(
        (entry) => Math.abs(entry.x - world.x) < 1e-4 && Math.abs(entry.z - world.z) < 1e-4,
      );
      expect(matches.length).toBeGreaterThanOrEqual(1);
      expect(matches.every((entry) => entry.layer === expectedLayer)).toBe(true);
    };
    expectPlacedAt({ col: 1, row: 0 }, "surface");
    expectPlacedAt({ col: 2, row: 10 }, "veil");
    expectPlacedAt({ col: 3, row: 20 }, "hollow");

    const deepWorld = getWorldPositionForHex({ col: 4, row: 30 });
    expect(
      placedByLayer.some((entry) => Math.abs(entry.x - deepWorld.x) < 1e-4 && Math.abs(entry.z - deepWorld.z) < 1e-4),
    ).toBe(false);
    expect(labels.children).toHaveLength(3);
    manager.destroy();
  });

  it("keeps each endgame source spire on its own layer variant even across mixed depths", async () => {
    createSpireKit.mockReset();
    createSpireKit.mockImplementation((layer = "surface") => ({ layer }));
    placedByLayer.length = 0;
    const projection = {
      getTiles: () => [
        { hexCoords: { col: 1, row: 0 }, occupierType: TileOccupier.Spire },
        { hexCoords: { col: 2, row: 10 }, occupierType: TileOccupier.Spire },
      ],
      subscribeTiles: () => () => {},
    };
    const manager = new SpireManager(
      new Scene(),
      projection as never,
      new Group(),
      undefined,
      undefined,
      undefined,
      null,
      ({ row }) => Math.floor(row / 10),
    );
    await manager.prepare();
    placedByLayer.length = 0;
    manager.advanceGameEnd(endgameFrame(9), 0.016, new PerspectiveCamera(), null);
    await manager.prepare();
    placedByLayer.length = 0;
    manager.advanceGameEnd(endgameFrame(9.1), 0.016, new PerspectiveCamera(), null);

    const expectEndgamePlaced = (hex: { col: number; row: number }, expectedLayer: string) => {
      const world = getWorldPositionForHex(hex);
      const matches = placedByLayer.filter(
        (entry) => Math.abs(entry.x - world.x) < 1e-4 && Math.abs(entry.z - world.z) < 1e-4,
      );
      expect(matches.length).toBeGreaterThanOrEqual(1);
      expect(matches.every((entry) => entry.layer === expectedLayer)).toBe(true);
    };
    expectEndgamePlaced({ col: 1, row: 0 }, "surface");
    expectEndgamePlaced({ col: 2, row: 10 }, "veil");
    manager.destroy();
  });

  it("does not retry a failed endgame spire compile on later frames", async () => {
    createSpireKit.mockReset();
    createSpireKit.mockImplementation((layer = "surface") => ({ layer }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const projection = {
        getTiles: () => [{ hexCoords: { col: 1, row: 0 }, occupierType: TileOccupier.Spire }],
        subscribeTiles: () => () => {},
      };
      let calls = 0;
      const compilePipelines = vi.fn(async () => {
        calls += 1;
        if (calls >= 2) throw new Error("compile failed");
      });
      const manager = new SpireManager(
        new Scene(),
        projection as never,
        new Group(),
        undefined,
        undefined,
        compilePipelines,
      );
      await manager.prepare();
      const afterFirstFail = compilePipelines.mock.calls.length;
      manager.advanceGameEnd(endgameFrame(9), 0.016, new PerspectiveCamera(), null);
      await manager.prepare();
      manager.advanceGameEnd(endgameFrame(9.1), 0.016, new PerspectiveCamera(), null);
      await manager.prepare();
      expect(compilePipelines.mock.calls.length).toBe(afterFirstFail);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      manager.destroy();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
