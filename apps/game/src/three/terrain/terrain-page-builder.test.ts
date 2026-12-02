import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { Biome } from "@bibliothecadao/eternum/biome";
import { BiomeType, StructureType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { terrainHexCorners, terrainHexToWorld } from "./terrain-coordinates";
import { plainTerrainPageRequest, prepareTerrainPage } from "./terrain-page-builder";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import type { TerrainCellInput, TerrainPageRequest } from "./terrain-types";

import { createAllBiomesTerrainRequest } from "./verification/terrain-verification-fixtures";
import { RIFT_DEPTH } from "./terrain-rift";

describe("prepareTerrainPage", () => {
  it("builds deterministic indexed terrain buffers", () => {
    const request = createRequest([cell(0, 0, BiomeType.Ocean)]);
    const first = prepareTerrainPage(request);
    const second = prepareTerrainPage(request);

    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.buffers.positions).toEqual(second.buffers.positions);
    expect(first.waterBuffers?.indices).toEqual(second.waterBuffers?.indices);
  });

  it("lays every dry tile's ground at one height, whatever its biome", () => {
    const page = prepareTerrainPage(
      createRequest([cell(0, 0, BiomeType.Grassland), cell(1, 0, BiomeType.Snow), cell(2, 0, BiomeType.Bare)]),
    );
    const heights = new Set(
      Array.from({ length: page.buffers.positions.length / 3 }, (_, at) => page.buffers.positions[at * 3 + 1]),
    );

    expect([...heights]).toEqual([TERRAIN_GROUND_HEIGHT]);
    expect(page.waterBuffers).toBeNull();
    expect(Array.from(page.buffers.waterDepth).every((depth) => depth === 0)).toBe(true);
  });

  it("draws the shore between an ocean and its beach, wandering off their shared edge", () => {
    const [ocean, beach] = [seeded(650, 48), seeded(651, 48)];
    expect([ocean.biome, beach.biome]).toEqual([BiomeType.Ocean, BiomeType.Beach]);
    const water = prepareTerrainPage(createRequest([ocean, beach])).waterBuffers!;
    const shoreline = Array.from(water.waterDepth.keys())
      .filter((index) => water.waterDepth[index] <= 0.002_001)
      .map((index) => water.positions[index * 3]);

    expect(Math.min(...water.waterDepth)).toBeCloseTo(0.002);
    expect(Math.max(...water.waterDepth)).toBeGreaterThan(0.05);
    expect(shoreline.length).toBeGreaterThan(2);
    const sharedEdge = Math.max(...terrainHexCorners(ocean.col, ocean.row).map(({ x }) => x));
    const offEdge = shoreline.map((x) => x - sharedEdge);
    expect(Math.max(...offEdge) - Math.min(...offEdge)).toBeGreaterThan(0.02);
  });

  it("is independent of input traversal order and changes identity with occupancy", () => {
    const first = cell(0, 0, BiomeType.Grassland);
    const second = cell(1, 0, BiomeType.Taiga);
    const forward = prepareTerrainPage(createRequest([first, second]));
    const reverse = prepareTerrainPage(createRequest([second, first]));
    const occupied = prepareTerrainPage(createRequest([{ ...first, occupied: true }, second]));

    expect(forward.fingerprint).toBe(reverse.fingerprint);
    expect(occupied.fingerprint).not.toBe(forward.fingerprint);
    expect(occupied.diagnostics.settlementSites).toBe(1);
  });

  it("includes road presentation in diagnostics and page identity", () => {
    const cells = [cell(0, 0, BiomeType.Grassland), cell(1, 0, BiomeType.Grassland)];
    const start = terrainHexToWorld(0, 0);
    const end = terrainHexToWorld(1, 0);
    const open = prepareTerrainPage(createRequest(cells));
    const routed = prepareTerrainPage({
      ...createRequest(cells),
      roadSegments: [{ end: [end.x, end.z], routeId: "first:second", start: [start.x, start.z] }],
    });

    expect(routed.diagnostics.roadSegments).toBe(1);
    expect(routed.fingerprint).not.toBe(open.fingerprint);
  });

  it("changes identity when halo exploration changes frontier shroud presentation", () => {
    const owned = unknownCell(0, 0);
    const hiddenNeighbor = unknownCell(1, 0);
    const exploredNeighbor = cell(1, 0, BiomeType.Grassland);
    const hidden = prepareTerrainPage({ ...createRequest([owned]), halo: [hiddenNeighbor] });
    const frontier = prepareTerrainPage({ ...createRequest([owned]), halo: [exploredNeighbor] });

    expect(hidden.shroudInstances[0].frontier).toBe(false);
    expect(hidden.diagnostics.fogTerrainCells).toBe(1);
    expect(hidden.buffers.positions.length).toBe(0);
    expect(frontier.shroudInstances[0].frontier).toBe(true);
    expect(frontier.diagnostics.fogTerrainCells).toBe(1);
    expect(frontier.buffers.positions.length).toBe(0);
    expect(frontier.fingerprint).not.toBe(hidden.fingerprint);
  });

  it("builds only revealed land beside unknown hexes", () => {
    const page = prepareTerrainPage(
      createRequest([
        cell(0, 0, BiomeType.Grassland),
        unknownCell(1, 0, BiomeType.Snow),
        unknownCell(2, 0, BiomeType.Scorched),
        unknownCell(3, 0, BiomeType.Bare),
      ]),
    );

    expect(page.diagnostics.fogTerrainCells).toBe(3);
    expect(page.buffers.positions.length).toBeGreaterThan(0);
    expect(page.waterBuffers).toBeNull();
  });

  it("builds a page's plain ground: the same land, with no settlement, road or prop laid over it", () => {
    const cells = [
      { ...cell(0, 0, BiomeType.TemperateDeciduousForest), occupied: true },
      cell(1, 0, BiomeType.TemperateDeciduousForest),
      cell(0, 1, BiomeType.Taiga),
      unknownCell(2, 0),
    ];
    const request: TerrainPageRequest = {
      ...createRequest(cells),
      roadSegments: [{ end: [1, 0], routeId: "fixture", start: [0, 0] }],
    };
    const full = prepareTerrainPage(request);
    expect(full.diagnostics.settlementSites).toBe(1);
    expect(full.diagnostics.roadSegments).toBe(1);

    const plain = prepareTerrainPage(plainTerrainPageRequest(request));
    expect(plain.diagnostics).toMatchObject({ fogTerrainCells: 1, roadSegments: 0, settlementSites: 0 });
    expect(plain.propInstances).toEqual([]);
    // Every explored cell still has its ground.
    expect(plain.buffers.positions.length).toBeGreaterThan(0);
    expect(plain.buffers.indices.length).toBe(
      prepareTerrainPage({ ...request, roadSegments: [], settlementAnchors: [] }).buffers.indices.length,
    );
  });

  it("carves a rift into its own tile, lights its neighbours, and leaves no crack along its edge", () => {
    const cells: TerrainCellInput[] = [];
    for (let col = 0; col < 3; col += 1)
      for (let row = 0; row < 3; row += 1) cells.push(cell(col, row, BiomeType.Grassland));
    const rifted: TerrainPageRequest = {
      ...createRequest(cells),
      settlementAnchors: [{ col: 1, row: 1, level: 1, structureId: "rift", structureType: StructureType.Rift }],
    };
    const after = prepareTerrainPage(rifted).buffers;
    const rift = terrainHexToWorld(1, 1);
    let groundHeight = -Infinity;

    const heightsAt = new Map<string, number[]>();
    let deepest = Infinity;
    let litNeighbourVertices = 0;
    for (let vertex = 0; vertex < after.positions.length / 3; vertex += 1) {
      const [x, y, z] = readAttribute(after.positions, vertex, 3);
      const [depth, glow] = readAttribute(after.rift!, vertex, 3);
      const fromRift = Math.hypot(x - rift.x, z - rift.z);
      if (fromRift < 0.5) deepest = Math.min(deepest, y);
      if (fromRift > 0.9 && fromRift < 1) groundHeight = Math.max(groundHeight, y);
      if (fromRift > 1.05 && glow > 0) {
        litNeighbourVertices += 1;
        expect(depth).toBe(0);
      }
      const key = `${x.toFixed(5)}:${z.toFixed(5)}`;
      heightsAt.set(key, [...(heightsAt.get(key) ?? []), y]);
    }
    expect(groundHeight - deepest).toBeGreaterThan(RIFT_DEPTH * 0.8);
    expect(litNeighbourVertices).toBeGreaterThan(0);
    for (const heights of heightsAt.values()) {
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1e-5);
    }
  });

  it("lays a layer's Rift on its own carved ground and every other layer tile on basalt", () => {
    const layerCell = (col: number, row: number, surface: 1 | "ethereal"): TerrainCellInput => ({
      ...cell(col, row, BiomeType.Grassland),
      surfacePresentation: surface,
    });
    const page = (surface: 1 | "ethereal") =>
      prepareTerrainPage({
        ...createRequest([layerCell(0, 0, surface), layerCell(1, 1, surface), layerCell(2, 1, surface)]),
        settlementAnchors: [{ col: 1, row: 1, level: 1, structureId: "rift", structureType: StructureType.Rift }],
        ...(surface === "ethereal" ? { surfacePresentation: "ethereal" as const } : {}),
      });
    const rift = terrainHexToWorld(1, 1);

    const layer = page(1);
    expect(Array.from(layer.riftInstances!)).toEqual([Math.fround(rift.x), Math.fround(rift.z), 1]);
    expect(layer.basaltInstances!.length).toBe(6);

    const ethereal = page("ethereal");
    expect(ethereal.riftInstances).toBeNull();
    expect(ethereal.basaltInstances!.length).toBe(9);
  });

  it("reads a cell whose exploration and biome disagree by its biome, so an explored tile has ground", () => {
    const disagreeing = [
      { ...cell(0, 0, BiomeType.Grassland), explored: false },
      { ...unknownCell(1, 0, BiomeType.None), explored: true },
    ];
    expect(() => prepareTerrainPage(createRequest(disagreeing))).toThrow();
    const plain = prepareTerrainPage(plainTerrainPageRequest(createRequest(disagreeing)));
    expect(plain.buffers.positions.length).toBeGreaterThan(0);
    expect(plain.diagnostics.fogTerrainCells).toBe(1);
  });

  it("rejects invalid topology instead of silently changing geometry density", () => {
    expect(() => prepareTerrainPage({ ...createRequest([cell(0, 0, BiomeType.Bare)]), subdivisions: 0 })).toThrow(
      "Terrain subdivisions must be an integer from 1 to 4",
    );
  });

  it("keeps shared surface attributes continuous", () => {
    const page = prepareTerrainPage(createAllBiomesTerrainRequest());
    const attributesByPosition = new Map<string, number[]>();
    const surfaceNormalsByPosition = new Map<string, number[]>();

    for (let vertex = 0; vertex < page.buffers.positions.length / 3; vertex += 1) {
      const position = readAttribute(page.buffers.positions, vertex, 3);
      const key = position.join(":");
      const normal = readAttribute(page.buffers.normals, vertex, 3);
      if (normal[1] > 0) {
        const existingNormal = surfaceNormalsByPosition.get(key);
        if (existingNormal) normal.forEach((value, index) => expect(value).toBeCloseTo(existingNormal[index], 5));
        else surfaceNormalsByPosition.set(key, normal);
      }
      const attributes = [
        position[1],
        ...readAttribute(page.buffers.colors, vertex, 3),
        ...readAttribute(page.buffers.uvs, vertex, 2),
        ...readAttribute(page.buffers.shore, vertex, 1),
      ];
      const existing = attributesByPosition.get(key);
      if (existing) {
        attributes.forEach((value, index) => expect(value).toBeCloseTo(existing[index], 5));
      } else {
        attributesByPosition.set(key, attributes);
      }
    }
  });

  it("reuses authoritative explored samples across duplicated terrain vertices", () => {
    const page = prepareTerrainPage(
      createRequest([cell(0, 0, BiomeType.TemperateRainForest), cell(1, 0, BiomeType.TemperateRainForest)]),
    );

    expect(page.diagnostics.exploredSurfaceSamples).toBeGreaterThan(0);
    expect(page.diagnostics.exploredSurfaceSamples).toBeLessThan(page.diagnostics.vertices);
  });

  it("warps absolute ground coordinates continuously to break visible material repetition", () => {
    const { positions, uvs } = prepareTerrainPage(createAllBiomesTerrainRequest()).buffers;
    let maximumOffset = 0;

    for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
      const [x, , z] = readAttribute(positions, vertex, 3);
      const [u, v] = readAttribute(uvs, vertex, 2);
      maximumOffset = Math.max(maximumOffset, Math.hypot(u - x, v - z));
    }

    expect(maximumOffset).toBeGreaterThan(0.01);
  });

  it("precomputes exact geometry bounds before the page reaches the main thread", () => {
    const { bounds, positions } = prepareTerrainPage(createAllBiomesTerrainRequest()).buffers;
    const [centerX, centerY, centerZ] = bounds.sphereCenter;
    let allVerticesInsideBox = true;
    let maximumDistance = 0;

    for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
      const [x, y, z] = readAttribute(positions, vertex, 3);
      allVerticesInsideBox &&=
        x >= bounds.boxMin[0] &&
        x <= bounds.boxMax[0] &&
        y >= bounds.boxMin[1] &&
        y <= bounds.boxMax[1] &&
        z >= bounds.boxMin[2] &&
        z <= bounds.boxMax[2];
      maximumDistance = Math.max(maximumDistance, Math.hypot(x - centerX, y - centerY, z - centerZ));
    }

    expect(allVerticesInsideBox).toBe(true);
    expect(maximumDistance).toBeLessThanOrEqual(bounds.sphereRadius + 1e-6);
  });
});

function readAttribute(buffer: Float32Array | Uint8Array, vertex: number, itemSize: number): number[] {
  return Array.from(buffer.subarray(vertex * itemSize, vertex * itemSize + itemSize));
}

function seeded(col: number, row: number): TerrainCellInput {
  return cell(col, row, Biome.getBiome(col, row, NEUTRAL_BIOME_CLIMATE));
}

function cell(col: number, row: number, biome: BiomeType): TerrainCellInput {
  return { biome, col, explored: true, occupied: false, previewBiome: biome, row };
}

function unknownCell(col: number, row: number, previewBiome = BiomeType.Grassland): TerrainCellInput {
  return { biome: null, col, explored: false, occupied: false, previewBiome, row };
}

function createRequest(cells: TerrainCellInput[]): TerrainPageRequest {
  return {
    cells,
    climate: NEUTRAL_BIOME_CLIMATE,
    halo: [],
    mapCenter: 0,
    pageKey: "builder-fixture",
    roadSegments: [],
    settlementAnchors: cells
      .filter(({ occupied }) => occupied)
      .map(({ col, row }) => ({
        col,
        level: 1,
        row,
        structureId: `fixture:${col}:${row}`,
        structureType: StructureType.Realm,
      })),
    subdivisions: 3,
  };
}
