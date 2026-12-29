import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType, StructureType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";

import { areaOf } from "@/testing/terrain/ground-area";
import { terrainHexToWorld } from "./terrain-coordinates";
import { plainTerrainPageRequest, prepareTerrainPage } from "./terrain-page-builder";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import type { TerrainCellInput, TerrainGeometryBuffers, TerrainPageRequest } from "./terrain-types";
import { isTerrainWaterBiome } from "./terrain-water";

import { createAllBiomesTerrainRequest } from "./verification/terrain-verification-fixtures";
import { RIFT_DEPTH } from "./terrain-rift";

describe("prepareTerrainPage", () => {
  it("builds deterministic indexed terrain buffers", () => {
    const request = createRequest([cell(0, 0, BiomeType.Ocean)]);
    const first = prepareTerrainPage(request);
    const second = prepareTerrainPage(request);

    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.buffers.positions).toEqual(second.buffers.positions);
    expect(first.buffers.indices).toEqual(second.buffers.indices);
  });

  it("lays every tile's ground at one height, water like every other biome", () => {
    const page = prepareTerrainPage(createAllBiomesTerrainRequest());
    const heights = new Set(
      Array.from({ length: page.buffers.positions.length / 3 }, (_, at) => page.buffers.positions[at * 3 + 1]),
    );

    expect([...heights]).toEqual([TERRAIN_GROUND_HEIGHT]);
  });

  it("covers a sea and its shore whole, with fewer triangles for the open water", () => {
    const biomeAt = (col: number) => (col < 1 ? BiomeType.Beach : BiomeType.Ocean);
    const cells = Array.from({ length: 7 }, (_, col) => Array.from({ length: 7 }, (_, row) => ({ col, row }))).flat();
    const pageOf = (biome: (col: number) => BiomeType) =>
      prepareTerrainPage(createRequest(cells.map(({ col, row }) => cell(col, row, biome(col))))).buffers;
    const coast = pageOf(biomeAt);
    const land = pageOf(() => BiomeType.Beach);

    expect(areaOf(coast)).toBeCloseTo(areaOf(land), 3);
    expect(openEdgeLength(coast)).toBeCloseTo(openEdgeLength(land), 3);
    expect(coast.indices.length).toBeLessThan(land.indices.length / 2);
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

  it("refuses a fogged tile with no preview biome on a full page, and lays plain ground for it on a plain page", () => {
    const unpreviewed = [cell(0, 0, BiomeType.Grassland), unknownCell(1, 0, BiomeType.None)];
    expect(() => prepareTerrainPage(createRequest(unpreviewed))).toThrow();
    const plain = prepareTerrainPage(plainTerrainPageRequest(createRequest(unpreviewed)));
    expect(plain.buffers.positions.length).toBeGreaterThan(0);
    expect(plain.diagnostics.fogTerrainCells).toBe(1);
  });

  it("rejects invalid topology instead of silently changing geometry density", () => {
    expect(() => prepareTerrainPage({ ...createRequest([cell(0, 0, BiomeType.Bare)]), subdivisions: 0 })).toThrow(
      "Terrain subdivisions must be an integer from 1 to 4",
    );
  });

  it("keeps shared land attributes continuous", () => {
    const request = createAllBiomesTerrainRequest();
    const page = prepareTerrainPage({
      ...request,
      cells: request.cells.filter(({ biome }) => !isTerrainWaterBiome(biome)),
    });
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
      const attributes = [position[1], ...readAttribute(page.buffers.tints, vertex, 3)];
      const existing = attributesByPosition.get(key);
      if (existing) {
        attributes.forEach((value, index) => expect(value).toBeCloseTo(existing[index], 5));
      } else {
        attributesByPosition.set(key, attributes);
      }
    }
  });

  it("keeps one vertex for each point of the ground that neighbouring tiles share", () => {
    const page = prepareTerrainPage(
      createRequest([cell(0, 0, BiomeType.TemperateRainForest), cell(1, 0, BiomeType.TemperateRainForest)]),
    );

    expect(page.diagnostics.exploredSurfaceSamples).toBeGreaterThan(0);
    expect(page.diagnostics.vertices).toBe(page.diagnostics.exploredSurfaceSamples);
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

const cornersOf = ({ positions, indices }: TerrainGeometryBuffers): [number, number][] =>
  Array.from(indices, (at) => [positions[at * 3], positions[at * 3 + 2]]);

function openEdgeLength(buffers: TerrainGeometryBuffers): number {
  const corners = cornersOf(buffers).map(([x, z]) => ({ x, z, key: `${x.toFixed(4)}:${z.toFixed(4)}` }));
  const edges = new Map<string, number>();
  corners.forEach((from, at) => {
    const to = corners[at % 3 === 2 ? at - 2 : at + 1];
    if (!edges.delete(`${to.key}>${from.key}`))
      edges.set(`${from.key}>${to.key}`, Math.hypot(to.x - from.x, to.z - from.z));
  });
  return [...edges.values()].reduce((sum, length) => sum + length, 0);
}

function cell(col: number, row: number, biome: BiomeType): TerrainCellInput {
  return { biome, col, occupied: false, previewBiome: biome, row };
}

function unknownCell(col: number, row: number, previewBiome = BiomeType.Grassland): TerrainCellInput {
  return { biome: null, col, occupied: false, previewBiome, row };
}

function createRequest(cells: TerrainCellInput[]): TerrainPageRequest {
  return {
    cells,
    climate: { ...NEUTRAL_BIOME_CLIMATE, layerCentre: { col: 0, row: 0 } },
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
