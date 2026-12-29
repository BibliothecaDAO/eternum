import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, getHexDistance, StructureType } from "@bibliothecadao/types";
import {
  BoxGeometry,
  EventDispatcher,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEEP_SURFACE_CODE } from "./ethereal-depths";
import { terrainHexToWorld } from "./terrain-coordinates";
import { TerrainField } from "./terrain-field";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import { TerrainFogField } from "./terrain-fog-field";
import { ProceduralTerrain } from "./procedural-terrain";
import { prepareTerrainPage } from "./terrain-page-builder";
import { LAYER_PROP_IDS } from "./terrain-prop-catalog";
import { TerrainPropPools } from "./terrain-prop-pools";
import { TerrainWildlife } from "./terrain-wildlife";
import type { TerrainCellInput } from "./terrain-types";
import { createTerrainPropCatalogFixture } from "./verification/terrain-prop-catalog-fixture";
import { isExploredCell } from "@/three/terrain/terrain-cell";

vi.mock("./terrain-prop-asset-cache", () => ({
  loadTerrainPropCatalog: () => Promise.resolve({ scene: createTerrainPropCatalogFixture() }),
}));

describe("ProceduralTerrain", () => {
  const pictures = new Map<number, FrameRequestCallback>();
  const drawNextPicture = () => {
    const asked = [...pictures.values()];
    pictures.clear();
    asked.forEach((draw) => draw(0));
  };

  beforeEach(() => {
    let asked = 0;
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => {
      pictures.set(++asked, draw);
      return asked;
    });
    vi.stubGlobal("cancelAnimationFrame", (picture: number) => pictures.delete(picture));
  });

  afterEach(() => {
    pictures.clear();
    vi.unstubAllGlobals();
  });

  it("draws the Veil and Hollow on the layer ground, the Deep on its floor, and retains Eternum basalt", () => {
    const terrain = new ProceduralTerrain();
    const source = request(BiomeType.Ocean, false);
    const cells: TerrainCellInput[] = ([1, 2, 3, "deep"] as const).map((surfacePresentation, col) => ({
      ...source.cells[0],
      col,
      surfacePresentation,
    }));
    cells.push({ ...cells[0], col: 5, biome: null });
    const deepBoard = { centre: { col: 0, row: 0 }, edge: 15, ringSpacing: 5, troopsLostByRing: [400, 300, 200, 100] };
    const frontier = prepareTerrainPage({ ...source, cells, climate: { ...source.climate, deepBoard } });
    const eternum = prepareTerrainPage({ ...source, pageKey: "alt", surfacePresentation: "ethereal" });
    terrain.present([frontier, eternum]);
    const meshes: InstancedMesh[] = [];
    terrain.object3d.traverse((object) => {
      if (object instanceof InstancedMesh && object.userData.basaltInstances) meshes.push(object);
    });
    expect(meshes.map((mesh) => mesh.userData.surfaceDepth).sort()).toEqual([0, 1, 2, 3, DEEP_SURFACE_CODE]);
    expect(meshes.map((mesh) => mesh.count)).toEqual([1, 1, 1, 1, 1]);
    expect(new Set(meshes.map((mesh) => mesh.material)).size).toBe(3);
    expect(new Set(meshes.map((mesh) => mesh.geometry)).size).toBe(1);
    expect(frontier.buffers.positions).toHaveLength(0);
    expect(frontier.propInstances.filter((prop) => !LAYER_PROP_IDS.some((id) => id === prop.archetype))).toEqual([]);
    const materials = {
      1: "terrain-layer-ground",
      2: "terrain-layer-ground",
      3: "terrain-layer-ground",
      [DEEP_SURFACE_CODE]: "terrain-deep-floor",
    };
    for (const [depth, name] of Object.entries(materials)) {
      const mesh = meshes.find((mesh) => mesh.userData.surfaceDepth === Number(depth))!;
      expect(Array.isArray(mesh.material)).toBe(false);
      expect((mesh.material as { name: string }).name).toBe(name);
    }
    expect(
      terrain
        .getEtherealPresentation()
        .map(({ depth, layerGround }) => [depth, layerGround])
        .sort(),
    ).toEqual([
      [0, false],
      [1, true],
      [2, true],
      [3, true],
      [DEEP_SURFACE_CODE, false],
    ]);
    const original = meshes.find((mesh) => mesh.userData.surfaceDepth === 0)!.material;
    terrain.present([eternum]);
    const remaining: InstancedMesh[] = [];
    terrain.object3d.traverse((object) => {
      if (object instanceof InstancedMesh && object.userData.basaltInstances) remaining.push(object);
    });
    expect(remaining).toHaveLength(1);
    expect(remaining[0].material).toBe(original);
    terrain.dispose();
  });

  it("reports a Veil tile holding a Rift as the layers' ground, on the Rift's own material", () => {
    const terrain = new ProceduralTerrain();
    const source = request(BiomeType.Grassland, false);
    const cells: TerrainCellInput[] = [0, 1].map((col) => ({ ...source.cells[0], col, surfacePresentation: 1 }));
    const anchor = { col: 1, level: 1, row: cells[1].row, structureId: "rift", structureType: StructureType.Rift };
    terrain.present([prepareTerrainPage({ ...source, cells, settlementAnchors: [anchor] })]);
    const veil = terrain.getEtherealPresentation().filter(({ depth }) => depth === 1);
    expect(veil.map(({ material, layerGround, instances }) => [material, layerGround, instances]).sort()).toEqual([
      ["terrain-layer-ground", true, 1],
      ["terrain-layerRift-ground", true, 1],
    ]);
    terrain.dispose();
  });

  it("uses one flat shared surface for every occupied state and camera distance", () => {
    const terrain = new ProceduralTerrain();
    const pages = [-1, 0].flatMap((pageRow) =>
      [-1, 0].map((pageCol) =>
        prepareTerrainPage({
          ...request(BiomeType.Grassland, false),
          surfacePresentation: "ethereal",
          pageKey: `basalt:${pageCol}:${pageRow}`,
          cells: Array.from({ length: 144 }, (_, index) => ({
            biome: BiomeType.Grassland,
            previewBiome: BiomeType.Grassland,
            occupied: index % 17 === 0,
            col: pageCol * 12 + (index % 12),
            row: pageRow * 12 + Math.floor(index / 12),
          })),
        }),
      ),
    );
    terrain.present(pages);
    const meshes: InstancedMesh[] = [];
    terrain.object3d.traverse((object) => {
      if (object instanceof InstancedMesh && object.userData.basaltInstances) meshes.push(object);
    });
    const far = meshes.filter((mesh) => mesh.name === "procedural-terrain-basalt");
    expect(meshes).toHaveLength(4);
    expect(far).toHaveLength(4);
    expect(new Set(meshes.map((mesh) => mesh.geometry)).size).toBe(1);
    expect(new Set(meshes.map((mesh) => mesh.material)).size).toBe(1);
    const initialMatrices = meshes.map((mesh) => Array.from(mesh.instanceMatrix.array));
    const initialTriangles = terrain.summarize(pages).triangles;
    const sharedDisposals = [...new Set(meshes.map((mesh) => mesh.geometry))].map((geometry) =>
      vi.spyOn(geometry, "dispose"),
    );
    const camera = new PerspectiveCamera();
    const draw = (height: number) => {
      camera.position.set(0, height, height);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      for (const mesh of far)
        mesh.onBeforeRender(
          // The shared instancing helper reads the backend on the first draw; a WebGL-shaped stub keeps it native.
          {} as Parameters<Mesh["onBeforeRender"]>[0],
          new Scene(),
          camera,
          mesh.geometry,
          Array.isArray(mesh.material) ? mesh.material[0] : mesh.material,
          null!,
        );
      expect(meshes.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(576);
    };
    for (const height of [35, 10, 2, 35]) {
      draw(height);
      expect(meshes.map((mesh) => Array.from(mesh.instanceMatrix.array))).toEqual(initialMatrices);
      expect(terrain.summarize(pages).triangles).toBe(initialTriangles);
      expect(terrain.summarize(pages).triangles).toBeLessThan(20_000);
    }
    expect(terrain.summarize(pages).geometryBytes).toBeLessThan(2 * 1024 * 1024);
    for (const page of pages) {
      const field = new TerrainField(page.request);
      for (const cell of page.request.cells) {
        const center = terrainHexToWorld(cell.col, cell.row);
        expect(field.sampleSurface(center.x, center.z).height).toBe(TERRAIN_GROUND_HEIGHT);
      }
    }
    terrain.present([pages[0]]);
    expect(sharedDisposals.every((spy) => spy.mock.calls.length === 0)).toBe(true);
    terrain.dispose();
    expect(sharedDisposals.every((spy) => spy.mock.calls.length === 1)).toBe(true);
  });

  it("builds basalt without world textures and retains its material across quality changes", async () => {
    const terrain = new ProceduralTerrain();
    terrain.setSurfacePresentation("ethereal");
    const prepared = prepareTerrainPage({ ...forestRequest(), surfacePresentation: "ethereal" });
    terrain.present([prepared]);
    const basalt = terrain.object3d.getObjectByName("procedural-terrain-basalt") as Mesh;
    const borders = terrain.object3d.getObjectByName("procedural-terrain-borders") as Mesh;
    expect(basalt).toBeDefined();
    expect(borders).toBeDefined();
    expect(terrain.object3d.getObjectByName("procedural-terrain-land")).toBeUndefined();
    expect(prepared.propInstances).toHaveLength(0);
    const material = basalt.material;
    const dispose = vi.spyOn(Array.isArray(material) ? material[0] : material, "dispose");
    terrain.setQuality("balanced");
    terrain.setQuality("high");
    expect(basalt.material).toBe(material);
    const basaltGeometryDispose = vi.spyOn(basalt.geometry, "dispose");
    const borderGeometryDispose = vi.spyOn(borders.geometry, "dispose");
    terrain.setSurfacePresentation("world");
    terrain.present([prepareTerrainPage(forestRequest())]);
    expect(basaltGeometryDispose).not.toHaveBeenCalled();
    expect(borderGeometryDispose).toHaveBeenCalledOnce();
    expect(terrain.object3d.getObjectByName("procedural-terrain-land")).toBeDefined();
    terrain.dispose();
    expect(dispose).toHaveBeenCalledOnce();
    expect(basaltGeometryDispose).toHaveBeenCalledOnce();
  });

  it.each([
    ["world", "procedural-terrain-land"],
    ["ethereal", "procedural-terrain-basalt"],
  ] as const)("draws the %s ground after a building that stands on it", async (surfacePresentation, ground) => {
    const { default: InstancedModel } = await import("@/three/managers/instanced-model");
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    const building = new InstancedModel({ scene, animations: [] }, 1, false, "castle");
    const terrain = new ProceduralTerrain();
    terrain.setSurfacePresentation(surfacePresentation);
    terrain.present([prepareTerrainPage({ ...forestRequest(), surfacePresentation })]);
    const drawnAt = terrain.object3d.getObjectByName(ground)!.renderOrder;
    expect(drawnAt).toBeGreaterThan(Math.max(...building.instancedMeshes.map((mesh) => mesh.renderOrder)));
    building.dispose();
    terrain.dispose();
  });

  it("atomically presents, reuses, replaces, and disposes page geometry", () => {
    const terrain = new ProceduralTerrain();
    const first = prepareTerrainPage(request(BiomeType.Grassland, false));
    const firstSummary = terrain.present([first]);
    const firstMesh = terrain.object3d.getObjectByName("procedural-terrain-land") as Mesh;
    const dispose = vi.spyOn(firstMesh.geometry, "dispose");
    // The renderer frees a mesh's render objects when the mesh itself fires dispose.
    const released = vi.fn();
    (firstMesh as unknown as EventDispatcher<{ dispose: object }>).addEventListener("dispose", released);

    expect(firstSummary.pages).toBe(1);
    const sameContent = prepareTerrainPage(request(BiomeType.Grassland, false));
    expect(sameContent.fingerprint).toBe(first.fingerprint);
    terrain.present([sameContent]);
    expect(dispose).not.toHaveBeenCalled();

    const replacement = prepareTerrainPage(request(BiomeType.Grassland, true));
    terrain.present([replacement]);
    expect(dispose).toHaveBeenCalledOnce();
    expect(released).not.toHaveBeenCalled();

    const replacementMesh = terrain.object3d.getObjectByName("procedural-terrain-land") as Mesh;
    replacementMesh.onAfterRender(
      {} as WebGLRenderer,
      new Scene(),
      new PerspectiveCamera(),
      replacementMesh.geometry,
      replacementMesh.material as never,
      null as never,
    );
    expect(released).toHaveBeenCalledOnce();
    const replacementDispose = vi.spyOn(replacementMesh.geometry, "dispose");
    terrain.dispose();
    terrain.dispose();
    expect(replacementDispose).toHaveBeenCalledOnce();
  });

  it("clears occupied prop tiles atomically and restores them without rebuilding terrain", async () => {
    const terrain = new ProceduralTerrain();
    await terrain.loadProps();
    const page = prepareTerrainPage(blockRequest("occupied", 0));
    terrain.present([page]);
    expect(page.propInstances.length).toBeGreaterThan(0);
    const mesh = terrain.object3d.getObjectByName("procedural-terrain-land") as Mesh;
    const geometry = mesh.geometry;
    const owner = page.propInstances[0];
    const occupied = (col: number, row: number) => col === owner.ownerCol && row === owner.ownerRow;
    terrain.refreshPropOccupancy(occupied);
    expect(terrain.getPropStats().instances).toBeLessThanOrEqual(
      page.propInstances.filter((p) => !occupied(p.ownerCol, p.ownerRow)).length,
    );
    expect(mesh.geometry).toBe(geometry);
    const metrics = terrain.getUploadMetrics();
    terrain.refreshPropOccupancy(occupied);
    expect(terrain.getUploadMetrics()).toEqual(metrics);
    terrain.refreshPropOccupancy(() => false);
    expect(terrain.getPropStats().instances).toBe(page.propInstances.length);
    terrain.dispose();
  });

  it.each([undefined, 1, 2] as const)(
    "moves the clear space around a traveller on surface %s",
    async (surfacePresentation) => {
      const terrain = new ProceduralTerrain();
      await terrain.loadProps();
      const source = blockRequest("traveller", 0);
      const cells = source.cells.map((cell) => ({ ...cell, surfacePresentation }));
      const page = prepareTerrainPage({ ...source, cells });
      terrain.present([page]);
      const plants = page.propInstances.map(({ ownerCol: col, ownerRow: row }) => ({ col, row }));
      expect(plants.length).toBeGreaterThan(0);
      const start = plants[0]!;
      for (const tile of [start, { col: start.col + 1, row: start.row }, { col: start.col + 8, row: start.row }]) {
        terrain.refreshPropOccupancy((col, row) => col === tile.col && row === tile.row);
        expect(terrain.getPropStats().instances).toBe(plants.filter((plant) => getHexDistance(plant, tile) > 1).length);
      }
      terrain.dispose();
    },
  );

  it("tells the animals of a tile taken in the next picture, once for all the changes of this one", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(forestRequest())]);
    const told = vi.spyOn(TerrainWildlife.prototype, "sync");
    const taken = forestRequest().cells[0]!;

    terrain.refreshPropOccupancy(() => false);
    terrain.refreshPropOccupancy((col, row) => col === taken.col && row === taken.row);
    expect(told).not.toHaveBeenCalled();

    drawNextPicture();
    expect(told).toHaveBeenCalledOnce();
    expect(told.mock.lastCall![0].filter(({ occupied }) => occupied)).toEqual([
      expect.objectContaining({ col: taken.col, row: taken.row }),
    ]);

    terrain.refreshPropOccupancy(() => false);
    terrain.dispose();
    drawNextPicture();
    expect(told).toHaveBeenCalledOnce();
    told.mockRestore();
  });

  it("samples the presented surface and rejects use after disposal", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(request(BiomeType.Bare, true))]);
    const center = terrainHexToWorld(0, 0);

    expect(terrain.sampleSurface(center.x, center.z).biome).toBe(BiomeType.Bare);
    terrain.dispose();
    expect(() => terrain.sampleSurface(center.x, center.z)).toThrow("ProceduralTerrain has been disposed");
  });

  it("samples the owning resident page instead of an earlier page's halo", () => {
    const terrain = new ProceduralTerrain();
    const covered = { ...unknownRequest(), pageKey: "covered" };
    const neighbor = {
      ...request(BiomeType.Bare, false),
      pageKey: "neighbor",
      cells: request(BiomeType.Bare, false).cells.map((cell) => ({ ...cell, col: 1 })),
      halo: request(BiomeType.Grassland, false).cells,
    };
    terrain.present([prepareTerrainPage(neighbor), prepareTerrainPage(covered)]);
    const expected = new TerrainField(covered).sampleSurface(0, 0);
    expect(terrain.sampleSurface(0, 0)).toEqual(expected);
    expect(expected.biome).toBeNull();
    expect(terrain.sampleSurface(-10, -10)).toEqual({ biome: null, height: 0, normal: [0, 1, 0] });
    terrain.dispose();
  });

  it("keeps terrain out of the interaction raycast path", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(request(BiomeType.Snow, false))]);
    const mesh = terrain.object3d.getObjectByName("procedural-terrain-land") as Mesh;

    expect(mesh.raycast.name).toBe("disableTerrainRaycast");
    terrain.dispose();
  });

  it("keeps newly explored terrain covered until commit and finishes the reveal without retained state", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(unknownRequest())]);
    expect(terrain.getShroudStats()).toMatchObject({ activeReveals: 0, instances: 1 });

    terrain.queueShroudReveal(0, 0);
    terrain.present([prepareTerrainPage(request(BiomeType.Grassland, false))]);
    expect(terrain.getShroudStats()).toMatchObject({ activeReveals: 1, instances: 0 });
    for (let frame = 0; frame < 20; frame += 1) terrain.update(0.05);
    expect(terrain.getShroudStats()).toMatchObject({ activeReveals: 0, instances: 0 });
    terrain.dispose();
  });

  it("writes only the changed page's prop slots and fog sub-rect on a later present", async () => {
    const terrain = new ProceduralTerrain();
    await terrain.loadProps();
    const west = prepareTerrainPage(blockRequest("west", 0));
    const east = prepareTerrainPage(blockRequest("east", 10));
    terrain.present([west]);
    const westUploads = collectPropUploads(terrain);
    clearPropUploads(terrain);
    terrain.present([west, east]);
    clearPropUploads(terrain);
    const settled = terrain.getUploadMetrics();
    expect(settled).toMatchObject({ fogMaskFullRebuilds: 2, fogMaskPageWrites: 0, propPoolPageWrites: 2 });
    expect(settled.propPoolFullRewrites).toBe(0);

    terrain.present([west, east]);
    expect(terrain.getUploadMetrics()).toEqual(settled);
    expect(collectPropUploads(terrain)).toHaveLength(0);

    const changedEast = prepareTerrainPage(blockRequest("east", 10, { exploredCell: [12, 6] }));
    expect(changedEast.fingerprint).not.toBe(east.fingerprint);
    terrain.present([west, changedEast]);
    const eastUploads = collectPropUploads(terrain);

    expect(eastUploads.length).toBeGreaterThan(0);
    expect(eastUploads.filter((upload) => westUploads.includes(upload))).toEqual([]);
    expect(terrain.getUploadMetrics()).toMatchObject({
      fogMaskFullRebuilds: 2,
      fogMaskPageWrites: 1,
      propPoolFullRewrites: 0,
      propPoolPageWrites: 3,
    });

    terrain.present([west]);
    expect(terrain.getPropStats().instances).toBe(west.propInstances.length);
    expect(terrain.getShroudStats().instances).toBe(west.shroudInstances.length);
    terrain.dispose();
  });

  it("commits ready pages incrementally with the same writes as one full presentation", async () => {
    const terrain = new ProceduralTerrain();
    await terrain.loadProps();
    const west = prepareTerrainPage(blockRequest("west", 0));
    const east = prepareTerrainPage(blockRequest("east", 10));

    expect(terrain.isPagePresented(west)).toBe(false);
    terrain.commitPages([west]);
    terrain.commitPages([east]);
    expect(terrain.isPagePresented(west)).toBe(true);
    const stepped = terrain.summarize([west, east]);
    const settled = terrain.getUploadMetrics();
    clearPropUploads(terrain);

    expect(stepped.pages).toBe(2);
    expect(settled).toMatchObject({ fogMaskFullRebuilds: 2, propPoolFullRewrites: 0, propPoolPageWrites: 2 });
    expect(terrain.present([west, east])).toEqual(stepped);
    expect(terrain.getUploadMetrics()).toEqual(settled);
    expect(collectPropUploads(terrain)).toHaveLength(0);
    terrain.dispose();
  });

  it("restores the prior complete presentation when a grouped page write fails", async () => {
    const terrain = new ProceduralTerrain();
    await terrain.loadProps();
    const writeProps = vi.spyOn(TerrainPropPools.prototype, "writePage");
    const previous = prepareTerrainPage(blockRequest("page", 0));
    terrain.present([previous]);
    const previousProps = writeProps.mock.calls.at(-1)![1];
    expect(previousProps.length).toBeGreaterThan(0);
    const previousMesh = terrain.object3d.getObjectByName("procedural-terrain-land") as Mesh;
    const disposePrevious = vi.spyOn(previousMesh.geometry, "dispose");
    const replacement = prepareTerrainPage(request(BiomeType.Taiga, false));
    const added = prepareTerrainPage({
      ...request(BiomeType.Beach, false),
      cells: [{ biome: null, col: 10, occupied: false, previewBiome: BiomeType.Beach, row: 0 }],
      pageKey: "added",
    });
    const setPage = TerrainFogField.prototype.setPage;
    let rejectAddedPage = true;
    vi.spyOn(TerrainFogField.prototype, "setPage").mockImplementation(function (
      this: TerrainFogField,
      pageKey,
      instances,
    ) {
      if (pageKey === "added" && rejectAddedPage) {
        rejectAddedPage = false;
        throw new Error("injected fog write failure");
      }
      return setPage.call(this, pageKey, instances);
    });

    writeProps.mockClear();
    expect(() => terrain.commitPages([replacement, added])).toThrow("injected fog write failure");
    const restoredProps = writeProps.mock.calls.filter(([key]) => key === previous.request.pageKey).at(-1)![1];
    expect(restoredProps).toEqual(previousProps);
    expect(terrain.getPropStats().instances).toBe(previousProps.length);

    const center = terrainHexToWorld(0, 0);
    expect(terrain.isPagePresented(previous)).toBe(true);
    expect(terrain.isPagePresented(replacement)).toBe(false);
    expect(terrain.sampleSurface(center.x, center.z).biome).toBe(BiomeType.Grassland);
    expect(disposePrevious).not.toHaveBeenCalled();
    expect(terrain.object3d.getObjectByName("procedural-terrain-land")).toBe(previousMesh);

    terrain.commitPages([replacement, added]);
    expect(terrain.isPagePresented(replacement)).toBe(true);
    expect(disposePrevious).toHaveBeenCalledOnce();
    terrain.dispose();
  });

  it("writes every retained page once when the prop catalog arrives after the pages", async () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(blockRequest("west", 0)), prepareTerrainPage(blockRequest("east", 10))]);
    expect(terrain.getUploadMetrics()).toMatchObject({ propPoolFullRewrites: 0, propPoolPageWrites: 0 });

    await terrain.loadProps();

    expect(terrain.getUploadMetrics()).toMatchObject({ propPoolFullRewrites: 1, propPoolPageWrites: 2 });
    expect(terrain.getPropStats().instances).toBeGreaterThan(0);
    terrain.dispose();
  });

  it("applies ambient motion preferences across LOD changes and releases its subscription", async () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(unknownRequest())]);
    await terrain.loadProps();
    const setWind = vi.spyOn(TerrainPropPools.prototype, "setWindStrength");
    const fogBefore = terrain.getShroudStats();
    useWorldAppearanceStore.getState().setReducedMotion(true);
    terrain.setQuality("balanced");
    terrain.setQuality("high");
    expect(setWind).toHaveBeenLastCalledWith(0);
    useWorldAppearanceStore.getState().setFogStyle("mist");
    expect(terrain.getShroudStats()).toEqual(fogBefore);
    terrain.dispose();
    setWind.mockClear();
    useWorldAppearanceStore.getState().setReducedMotion(false);
    useWorldAppearanceStore.getState().setFogStyle("clear");
    expect(setWind).not.toHaveBeenCalled();
    setWind.mockRestore();
  });

  it("hides wildlife for balanced quality and reduced motion, then releases it with its terrain page", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(forestRequest())]);
    const wildlife = terrain.object3d.getObjectByName("terrain-wildlife")!;
    expect(terrain.getWildlifeStats().count).toBe(0);
    expect(wildlife.visible).toBe(true);
    terrain.setQuality("balanced");
    expect(wildlife.visible).toBe(false);
    terrain.setQuality("high");
    expect(wildlife.visible).toBe(true);
    useWorldAppearanceStore.getState().setReducedMotion(true);
    expect(wildlife.visible).toBe(false);
    terrain.present([]);
    expect(terrain.getWildlifeStats().count).toBe(0);
    terrain.dispose();
    useWorldAppearanceStore.getState().setReducedMotion(false);
  });

  it("retains a requested quality preference while the catalog loads", async () => {
    const pools = {
      dispose: vi.fn(),
      getStats: vi.fn(() => ({ groundCoverInstances: 0, instances: 0, triangles: 0 })),
      object3d: new Group(),
      setLod: vi.fn(),
      setWindStrength: vi.fn(),
      writePage: vi.fn(),
    };
    const load = vi.spyOn(TerrainPropPools, "load").mockResolvedValue(pools as unknown as TerrainPropPools);
    const terrain = new ProceduralTerrain();

    terrain.setQuality("balanced");
    await terrain.loadProps();

    expect(pools.setLod).toHaveBeenCalledWith("far");
    expect(pools.setWindStrength).toHaveBeenCalledWith(0.35);
    expect(terrain.getQuality()).toBe("balanced");
    terrain.dispose();
    load.mockRestore();
  });

  it("presents bounded movement effects according to the quality preference", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(request(BiomeType.Bare, false))]);
    terrain.setMovementInteractions([
      { entityId: 3, isMoving: true, mode: "naval", worldX: 2, worldY: 0, worldZ: 4, yaw: 0.5 },
      { entityId: 8, isMoving: false, mode: "naval", worldX: 5, worldY: 0, worldZ: 6, yaw: 0 },
      { entityId: 13, isMoving: true, mode: "ground", worldX: 0, worldY: 0, worldZ: 0, yaw: 0 },
    ]);
    terrain.update(0);

    expect(terrain.getMovementInteractionStats()).toMatchObject({
      drawCalls: 2,
      dust: { activeParticles: 1, emitters: 1, triangles: 2 },
      triangles: 6,
      water: { instances: 2, triangles: 4, wakes: 1 },
    });
    terrain.setQuality("balanced");
    terrain.update(0);
    expect(terrain.getMovementInteractionStats().drawCalls).toBe(2);
    terrain.setQuality("high");
    terrain.update(0);
    expect(terrain.getMovementInteractionStats()).toMatchObject({
      drawCalls: 2,
      dust: { activeParticles: 1, emitters: 1 },
      water: { instances: 2, triangles: 4, wakes: 1 },
    });
    terrain.dispose();
  });

  it("counts a settlement influence once when it overlaps multiple prepared pages", () => {
    const terrain = new ProceduralTerrain();
    const anchor = { col: 0, level: 2, row: 0, structureId: "realm", structureType: StructureType.Realm };
    const first = prepareTerrainPage({
      ...request(BiomeType.Grassland, true),
      pageKey: "first",
      settlementAnchors: [anchor],
    });
    const second = prepareTerrainPage({
      ...request(BiomeType.Grassland, false),
      cells: [
        {
          biome: BiomeType.Grassland,
          col: 1,

          occupied: false,
          previewBiome: BiomeType.Grassland,
          row: 0,
        },
      ],
      pageKey: "second",
      settlementAnchors: [anchor],
    });

    expect(terrain.present([first, second]).settlementSites).toBe(1);
    terrain.dispose();
  });

  it("retains replaced page render objects until the replacement land mesh finishes its main pass", () => {
    const terrain = new ProceduralTerrain();
    const initial = prepareTerrainPage(blockRequest("page", 0));
    terrain.present([initial]);

    const findLandMesh = (): Mesh | null => {
      let found: Mesh | null = null;
      terrain.object3d.traverse((object) => {
        if (object instanceof Mesh && object.name === "procedural-terrain-land") found = object;
      });
      return found;
    };

    const firstLand = findLandMesh();
    expect(firstLand).not.toBeNull();
    let disposedCount = 0;
    (firstLand as unknown as EventDispatcher<{ dispose: object }>).addEventListener("dispose", () => {
      disposedCount += 1;
    });

    const updated = prepareTerrainPage(blockRequest("page", 0, { exploredCell: [0, 6] }));
    terrain.present([updated]);

    const replacementLand = findLandMesh();
    expect(replacementLand).not.toBeNull();
    expect(replacementLand).not.toBe(firstLand);
    expect(disposedCount).toBe(0);

    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const overrideMaterial = new MeshBasicMaterial();
    scene.overrideMaterial = overrideMaterial;
    replacementLand!.onAfterRender(
      {} as WebGLRenderer,
      scene,
      camera,
      replacementLand!.geometry,
      overrideMaterial,
      null as never,
    );
    expect(disposedCount).toBe(0);

    scene.overrideMaterial = null;
    replacementLand!.onAfterRender(
      {} as WebGLRenderer,
      scene,
      camera,
      replacementLand!.geometry,
      replacementLand!.material as never,
      null as never,
    );
    expect(disposedCount).toBe(1);

    overrideMaterial.dispose();
    terrain.dispose();
  });

  it("flushes retired page groups on dispose even if the replacement page never rendered", () => {
    const terrain = new ProceduralTerrain();
    terrain.present([prepareTerrainPage(blockRequest("page", 0))]);
    let firstLand: Mesh | null = null;
    terrain.object3d.traverse((object) => {
      if (object instanceof Mesh && object.name === "procedural-terrain-land") firstLand = object;
    });
    expect(firstLand).not.toBeNull();
    let disposedCount = 0;
    (firstLand as unknown as EventDispatcher<{ dispose: object }>).addEventListener("dispose", () => {
      disposedCount += 1;
    });

    terrain.present([prepareTerrainPage(blockRequest("page", 0, { exploredCell: [1, 6] }))]);
    expect(disposedCount).toBe(0);

    terrain.dispose();
    expect(disposedCount).toBe(1);
  });

  it("precompiles terrain prop pools through compilePipelines before attaching them to the terrain root", async () => {
    const scene = new Scene();
    let attachedBeforeCompile = true;
    const compilePipelines = vi.fn(async (object, targetScene) => {
      expect(targetScene).toBe(scene);
      attachedBeforeCompile = terrain.object3d.children.includes(object);
    });
    const terrain = new ProceduralTerrain({ scene, compilePipelines });
    await terrain.loadProps();
    expect(compilePipelines).toHaveBeenCalledOnce();
    expect(compilePipelines).toHaveBeenCalledWith(expect.objectContaining({ name: "terrain-prop-pools" }), scene);
    expect(attachedBeforeCompile).toBe(false);
    expect(terrain.arePropsLoaded()).toBe(true);
    terrain.dispose();
  });

  it("builds a page's ground pipelines ahead with the material it is later drawn in, showing nothing yet", async () => {
    const scene = new Scene();
    const built: unknown[] = [];
    const terrain = new ProceduralTerrain({
      scene,
      compilePipelines: async (object) =>
        object.traverse((part) => void (part instanceof Mesh && built.push([part.name, part.material]))),
    });
    const page = prepareTerrainPage(request(BiomeType.Grassland, false));
    const asked = vi.spyOn(terrain, "preparePageAsync").mockImplementation(async (one) => prepareTerrainPage(one));

    await terrain.prepareGround(request(BiomeType.Grassland, false));

    expect(asked.mock.calls.map(([{ cells, plain }]) => [cells.length, plain])).toEqual([[1, true]]);
    expect(terrain.isPagePresented(page)).toBe(false);
    terrain.present([page]);
    const shown: unknown[] = [];
    terrain.object3d.traverse((part) => void (part.name === "procedural-terrain-land" && shown.push(part)));
    expect(built).toEqual((shown as Mesh[]).map(({ name, material }) => [name, material]));
    expect(shown).toHaveLength(1);
    terrain.dispose();
  });
});

function request(biome: BiomeType, occupied: boolean) {
  return {
    cells: [{ biome, col: 0, occupied, previewBiome: biome, row: 0 }],
    climate: { ...NEUTRAL_BIOME_CLIMATE, layerCentre: { col: 0, row: 0 } },
    halo: [],
    mapCenter: 0,
    pageKey: "page",
    roadSegments: [],
    settlementAnchors: [],
    subdivisions: 2,
  };
}

function unknownRequest() {
  return {
    ...request(BiomeType.None, false),
    cells: [{ biome: null, col: 0, occupied: false, previewBiome: BiomeType.Grassland, row: 0 }],
  };
}

function forestRequest() {
  const source = blockRequest("forest", 0);
  return {
    ...source,
    cells: source.cells.map((cell) => ({
      ...cell,
      biome: isExploredCell(cell) ? BiomeType.TemperateRainForest : null,
      previewBiome: BiomeType.TemperateRainForest,
    })),
  };
}

/**
 * Six explored grassland columns from `minCol` over rows 0..5 plus two unexplored rows beneath them; `exploredCell`
 * explores one of the fogged cells, which changes both the page's props and its shroud.
 */
function blockRequest(pageKey: string, minCol: number, options: { exploredCell?: readonly [number, number] } = {}) {
  const cells: TerrainCellInput[] = [];
  for (let row = 0; row <= 7; row += 1) {
    for (let col = minCol; col < minCol + 6; col += 1) {
      const explored = row <= 5 || (col === options.exploredCell?.[0] && row === options.exploredCell?.[1]);
      cells.push({
        biome: explored ? BiomeType.Grassland : null,
        col,
        occupied: false,
        previewBiome: BiomeType.Grassland,
        row,
      });
    }
  }
  return { ...request(BiomeType.Grassland, false), cells, pageKey };
}

function propPoolMeshes(terrain: ProceduralTerrain): InstancedMesh[] {
  const meshes: InstancedMesh[] = [];
  terrain.object3d.traverse((object) => {
    if (object instanceof InstancedMesh && object.name.startsWith("terrain-prop-pool:")) meshes.push(object);
  });
  return meshes;
}

/** Every queued instance-matrix upload as `pool@start`, the sub-range identity a page's slot owns. */
function collectPropUploads(terrain: ProceduralTerrain): string[] {
  return propPoolMeshes(terrain).flatMap((mesh) =>
    mesh.instanceMatrix.updateRanges.map((range) => `${mesh.name}@${range.start}`),
  );
}

/** What the renderer does to the asserted matrix ranges after consuming them on a draw. */
function clearPropUploads(terrain: ProceduralTerrain): void {
  propPoolMeshes(terrain).forEach((mesh) => mesh.instanceMatrix.clearUpdateRanges());
}
