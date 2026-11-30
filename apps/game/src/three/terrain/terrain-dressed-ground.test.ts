import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";
import { InstancedMesh, Mesh, type Material } from "three";
import { describe, expect, it, vi } from "vitest";

import { ProceduralTerrain } from "./procedural-terrain";
import { BLANKET_KINDS } from "./terrain-blanket";
import { TERRAIN_DRESSING } from "./terrain-dressing";
import { TerrainField } from "./terrain-field";
import { prepareTerrainDressedGround } from "./terrain-ground-cover";
import { prepareTerrainPage } from "./terrain-page-builder";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

const cell = (col: number, row: number, biome: BiomeType, over: Partial<TerrainCellInput> = {}): TerrainCellInput => ({
  biome,
  col,
  explored: true,
  occupied: false,
  previewBiome: biome,
  row,
  ...over,
});

const pageRequest = (cells: TerrainCellInput[], over: Partial<TerrainPageRequest> = {}): TerrainPageRequest => ({
  cells,
  climate: NEUTRAL_BIOME_CLIMATE,
  halo: [],
  mapCenter: 0,
  pageKey: "dressed-test",
  roadSegments: [],
  settlementAnchors: [],
  subdivisions: 2,
  ...over,
});

describe("terrain dressed ground", () => {
  it("defines a dressing recipe for every BiomeType and keeps non-land biomes bare", () => {
    const usedBlankets = new Set<string>();
    for (const biome of Object.values(BiomeType)) {
      const dressing = TERRAIN_DRESSING[biome];
      expect(dressing).toBeDefined();
      if (dressing.blanket !== "none") usedBlankets.add(dressing.blanket);
    }
    expect([...usedBlankets].sort()).toEqual([...BLANKET_KINDS].sort());
    for (const bare of [BiomeType.None, BiomeType.Underground, BiomeType.Ocean, BiomeType.DeepOcean]) {
      expect(TERRAIN_DRESSING[bare]).toMatchObject({ blades: 0, leaves: 0, stones: 0, blanket: "none" });
    }
  });

  it("produces blankets, blades, leaves, stones, and snow flakes for explored overworld tiles and skips unexplored, ethereal, and occupied tiles", () => {
    const request = pageRequest([
      cell(0, 0, BiomeType.Grassland),
      cell(1, 0, BiomeType.TemperateDeciduousForest),
      cell(2, 0, BiomeType.Scorched),
      cell(3, 0, BiomeType.Snow),
      cell(4, 0, BiomeType.SubtropicalDesert),
      cell(5, 0, BiomeType.Grassland, { occupied: true }),
      cell(6, 0, BiomeType.Grassland, { explored: false, biome: null, previewBiome: BiomeType.Grassland }),
    ]);
    const dressed = prepareTerrainDressedGround(request, new TerrainField(request));
    expect(dressed).not.toBeNull();
    expect(dressed!.blankets.map((blanket) => blanket.kind).sort()).toEqual(["dunes", "rock", "snow"]);
    expect(dressed!.blades!.count).toBeGreaterThan(0);
    expect(dressed!.leaves!.count).toBeGreaterThan(0);
    expect(dressed!.stones!.count).toBeGreaterThan(0);
    expect(dressed!.snowFlakes!.count).toBeGreaterThan(0);

    const occupiedOnly = pageRequest([cell(0, 0, BiomeType.Grassland, { occupied: true })]);
    expect(prepareTerrainDressedGround(occupiedOnly, new TerrainField(occupiedOnly))).toBeNull();

    const etherealOnly = pageRequest([cell(0, 0, BiomeType.Grassland)], { surfacePresentation: "ethereal" });
    expect(prepareTerrainDressedGround(etherealOnly, new TerrainField(etherealOnly))).toBeNull();
  });

  it("keeps snow blankets full depth across page boundaries when matching halo tiles sit beside them", () => {
    const isolated = pageRequest([cell(0, 0, BiomeType.Snow)]);
    const continuous = pageRequest([cell(0, 0, BiomeType.Snow)], {
      halo: [
        cell(1, 0, BiomeType.Snow),
        cell(-1, 0, BiomeType.Snow),
        cell(0, 1, BiomeType.Snow),
        cell(1, 1, BiomeType.Snow),
        cell(0, -1, BiomeType.Snow),
        cell(1, -1, BiomeType.Snow),
        cell(2, 0, BiomeType.Snow),
        cell(-2, 0, BiomeType.Snow),
        cell(-1, 1, BiomeType.Snow),
        cell(-1, -1, BiomeType.Snow),
        cell(2, 1, BiomeType.Snow),
        cell(2, -1, BiomeType.Snow),
        cell(0, 2, BiomeType.Snow),
        cell(1, 2, BiomeType.Snow),
        cell(-1, 2, BiomeType.Snow),
        cell(0, -2, BiomeType.Snow),
        cell(1, -2, BiomeType.Snow),
        cell(-1, -2, BiomeType.Snow),
      ],
    });
    const isolatedSnow = prepareTerrainDressedGround(isolated, new TerrainField(isolated))!.blankets[0]!;
    const continuousSnow = prepareTerrainDressedGround(continuous, new TerrainField(continuous))!.blankets[0]!;
    const minIsolatedDepth = Math.min(...isolatedSnow.depths);
    const minContinuousDepth = Math.min(...continuousSnow.depths);
    expect(minIsolatedDepth).toBeLessThan(0.5);
    expect(minContinuousDepth).toBe(1);
  });

  it("ties scatter visibility to propLod, skips redundant occupancy uploads, reports stats, and disposes per-page buffers without leaking shared resources", () => {
    const terrain = new ProceduralTerrain();
    const request = pageRequest([cell(0, 0, BiomeType.Grassland), cell(1, 0, BiomeType.Scorched)], {
      settlementAnchors: [{ col: 4, row: 4, level: 1, structureId: "realm-far", structureType: StructureType.Realm }],
    });
    const prepared = prepareTerrainPage(request);
    terrain.present([prepared]);

    const blades = terrain.object3d.getObjectByName("terrain-dressed-blades") as InstancedMesh;
    const rock = terrain.object3d.getObjectByName("terrain-dressed-rock") as Mesh;
    expect(blades).toBeInstanceOf(InstancedMesh);
    expect(rock).toBeInstanceOf(Mesh);
    expect((rock.material as { flatShading?: boolean }).flatShading).toBe(false);

    const highCount = blades.count;
    expect(highCount).toBeGreaterThan(0);
    expect(terrain.getPropStats().groundCoverInstances).toBeGreaterThanOrEqual(highCount);
    const highSummary = terrain.summarize([prepared]);
    expect(highSummary.groundCoverInstances).toBeGreaterThanOrEqual(highCount);
    expect(highSummary.propTriangles).toBeGreaterThan(0);
    expect(highSummary.triangles).toBeGreaterThan(prepared.diagnostics.triangles);

    terrain.setQuality("balanced");
    expect(blades.visible).toBe(false);
    expect(terrain.getPropStats().groundCoverInstances).toBe(0);
    terrain.setQuality("high");
    expect(blades.visible).toBe(true);
    expect(blades.count).toBe(highCount);

    const fullRockIndices = rock.geometry.getIndex()!.count;
    const sharedBladeGeoDispose = vi.spyOn(blades.geometry, "dispose");
    const sharedBladeMatDispose = vi.spyOn(blades.material as Material, "dispose");
    const perPageRockGeoDispose = vi.spyOn(rock.geometry, "dispose");
    const sharedRockMatDispose = vi.spyOn(rock.material as Material, "dispose");

    const occupyGrass = (col: number, row: number) => col === 0 && row === 0;
    terrain.refreshPropOccupancy(occupyGrass);
    expect(blades.count).toBe(0);
    expect(blades.visible).toBe(false);
    expect(rock.visible).toBe(true);
    expect(rock.geometry.drawRange.count).toBe(fullRockIndices);
    expect(perPageRockGeoDispose).not.toHaveBeenCalled();

    const afterFirstOccupancy = terrain.getUploadMetrics();
    terrain.refreshPropOccupancy(occupyGrass);
    expect(terrain.getUploadMetrics()).toEqual(afterFirstOccupancy);

    const occupyBoth = (col: number, row: number) => (col === 0 && row === 0) || (col === 1 && row === 0);
    terrain.refreshPropOccupancy(occupyBoth);
    expect(rock.visible).toBe(false);
    expect(rock.geometry.drawRange.count).toBe(0);
    const afterBlanketFilter = terrain.getUploadMetrics();
    expect(afterBlanketFilter.dressedBlanketIndexWrites).toBeGreaterThan(afterFirstOccupancy.dressedBlanketIndexWrites);
    terrain.refreshPropOccupancy(occupyBoth);
    expect(terrain.getUploadMetrics()).toEqual(afterBlanketFilter);

    terrain.refreshPropOccupancy(() => false);
    expect(blades.count).toBe(highCount);
    expect(blades.visible).toBe(true);
    expect(rock.visible).toBe(true);
    expect(rock.geometry.drawRange.count).toBe(fullRockIndices);

    const bladeMatrices = blades.instanceMatrix.array;
    const bladeColors = blades.instanceColor?.array;

    terrain.present([]);
    expect(blades.count).toBe(0);
    expect(blades.visible).toBe(false);
    expect(perPageRockGeoDispose).toHaveBeenCalledOnce();
    expect(sharedBladeGeoDispose).not.toHaveBeenCalled();
    expect(sharedBladeMatDispose).not.toHaveBeenCalled();
    expect(sharedRockMatDispose).not.toHaveBeenCalled();

    const nextPage = prepareTerrainPage(pageRequest([cell(2, 0, BiomeType.Grassland)], { pageKey: "dressed-test-2" }));
    terrain.present([nextPage]);
    const nextCount = blades.count;
    expect(terrain.object3d.getObjectByName("terrain-dressed-blades")).toBe(blades);
    expect(blades.instanceMatrix.array).toBe(bladeMatrices);
    expect(blades.instanceColor?.array).toBe(bladeColors);
    expect(nextCount).toBeGreaterThan(0);
    expect(blades.instanceMatrix.array.byteLength).toBeLessThan(128 * 1024 * 1024);

    terrain.present([prepared, nextPage]);
    expect(blades.count).toBe(highCount + nextCount);
    expect(blades.instanceMatrix.array).toBe(bladeMatrices);

    terrain.dispose();
    expect(sharedBladeGeoDispose).toHaveBeenCalledOnce();
    expect(sharedBladeMatDispose).toHaveBeenCalledOnce();
    expect(sharedRockMatDispose).toHaveBeenCalledOnce();
  });

  it("skips dressed-ground worker buffers, scatter pools, and blanket meshes when disabled on a terrain instance", async () => {
    const cells = [cell(0, 0, BiomeType.Grassland), cell(1, 0, BiomeType.Scorched), cell(2, 0, BiomeType.Snow)];
    const dressedPage = prepareTerrainPage(pageRequest(cells));
    const bareRequest = pageRequest(cells, { dressedGround: false });
    const barePage = prepareTerrainPage(bareRequest);

    expect(dressedPage.dressedGround).not.toBeNull();
    expect(barePage.dressedGround).toBeNull();
    expect(barePage.diagnostics.geometryBytes).toBeLessThan(dressedPage.diagnostics.geometryBytes);
    expect(barePage.fingerprint).not.toBe(dressedPage.fingerprint);

    const terrain = new ProceduralTerrain({ dressedGround: false });
    expect(terrain.object3d.getObjectByName("terrain-dressed-pools")).toBeUndefined();
    expect(terrain.object3d.getObjectByName("terrain-dressed-blades")).toBeUndefined();

    const dispatchedRequests: TerrainPageRequest[] = [];
    vi.stubGlobal(
      "Worker",
      class {
        private readonly listeners = new Map<string, Set<(event: MessageEvent) => void>>();
        addEventListener(type: string, listener: (event: MessageEvent) => void) {
          const group = this.listeners.get(type) ?? new Set();
          group.add(listener);
          this.listeners.set(type, group);
        }
        removeEventListener(type: string, listener: (event: MessageEvent) => void) {
          this.listeners.get(type)?.delete(listener);
        }
        postMessage(message: { id: number; kind: "terrain-page"; request: TerrainPageRequest }) {
          dispatchedRequests.push(message.request);
          const page = prepareTerrainPage(message.request);
          const event = { data: { id: message.id, kind: "terrain-page", page } } as MessageEvent;
          this.listeners.get("message")?.forEach((listener) => listener(event));
        }
        terminate() {}
      },
    );
    try {
      const preparedFromAsync = await terrain.preparePageAsync(pageRequest(cells));
      expect(dispatchedRequests).toHaveLength(1);
      expect(dispatchedRequests[0]?.dressedGround).toBe(false);
      expect(preparedFromAsync.dressedGround).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }

    terrain.present([dressedPage]);
    const dressedObjects: string[] = [];
    terrain.object3d.traverse((object) => {
      if (object.name.startsWith("terrain-dressed-")) dressedObjects.push(object.name);
    });
    expect(dressedObjects).toEqual([]);
    expect(terrain.getPropStats().groundCoverInstances).toBe(0);
    expect(terrain.getUploadMetrics()).toMatchObject({
      dressedBlanketIndexWrites: 0,
      dressedInstancesUploaded: 0,
      dressedPoolRewrites: 0,
    });
    expect(terrain.summarize([dressedPage]).triangles).toBe(dressedPage.diagnostics.triangles);

    terrain.setQuality("balanced");
    terrain.refreshPropOccupancy(() => true);
    terrain.dispose();
  });
});
