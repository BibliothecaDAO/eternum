import { NEUTRAL_BIOME_CLIMATE } from "@bibliothecadao/eternum";
import { BiomeType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { createLocalTerrainLabRequest } from "@/testing/terrain/local-terrain-lab";
import { TERRAIN_HEX_HORIZONTAL_SPACING, terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { TerrainField } from "@/three/terrain/terrain-field";
import { getTerrainPropPlacementLayer } from "@/three/terrain/terrain-prop-catalog";
import { prepareTerrainPropInstances } from "@/three/terrain/terrain-props";
import type { TerrainPageRequest } from "@/three/terrain/terrain-types";
import {
  createHexceptionTerrainRequest,
  createHexceptionVillage,
  getLocalHexDisk,
  getLocalTerrainRegions,
  LOCAL_REGION_RADIUS,
  resolveLocalHexOnMap,
} from "./hexception-terrain";

describe("shared local terrain", () => {
  it.each([1, 2, 3, 4, 5])("keeps radius %s buildable cells inside a complete terrain surround", (radius) => {
    const request = createLocalTerrainLabRequest(radius);
    expect(request.cells.filter((cell) => cell.occupied)).toHaveLength(1 + 3 * radius * (radius + 1));
    expect(request.cells).toHaveLength(1 + 3 * (radius + 2) * (radius + 3));
    expect(request.settlementAnchors).toHaveLength(1 + 3 * radius * (radius + 1));
    expect(new Set(request.cells.map((cell) => `${cell.col}:${cell.row}`)).size).toBe(request.cells.length);
    expect(request.subdivisions).toBe(2);
  });

  it("preserves parity across negative and positive rows", () => {
    for (const row of [-3, 0, 3]) {
      const cells = getLocalHexDisk({ col: -5, row }, 3);
      expect(cells).toHaveLength(37);
      expect(cells.filter((cell) => cell.isBorder)).toHaveLength(18);
    }
  });
});

describe("local terrain coverage", () => {
  it.each([-3, 0, 3])("packs both world rings without gaps or overlaps at row %s", (row) => {
    const origin = { col: 7, row };
    const regions = getLocalTerrainRegions(origin, 4);
    expect(regions).toHaveLength(19);
    expect(regions.filter((region) => region.isMainHex)).toHaveLength(1);
    expect(regions.map((region) => region.targetHex)).toEqual(getLocalHexDisk(origin, 2));
    const cells = regions.flatMap(({ center }) => getLocalHexDisk({ col: center[0] + 10, row: center[1] + 10 }, 4));
    const keys = new Set(cells.map(({ col, row }) => `${col}:${row}`));
    expect(keys.size).toBe(19 * 61);
    for (const { col, row } of getLocalHexDisk({ col: 10, row: 10 }, 16)) {
      expect(keys.has(`${col}:${row}`), `missing local cell ${col}:${row}`).toBe(true);
    }
  });
});

describe("local plant density", () => {
  const treesIn = (request: TerrainPageRequest) =>
    prepareTerrainPropInstances(request, new TerrainField(request)).filter(
      ({ archetype }) => getTerrainPropPlacementLayer(archetype) === "canopy",
    ).length;

  it("spreads a wooded map tile's trees across the local hexes that span its width", () => {
    const cells = getLocalHexDisk({ col: 0, row: 0 }, 10).map(({ col, row }) => ({
      biome: BiomeType.Taiga,
      col,
      explored: true,
      occupied: false,
      previewBiome: BiomeType.Taiga,
      row,
    }));
    const local = createHexceptionTerrainRequest(cells, NEUTRAL_BIOME_CLIMATE, "local-taiga");
    const asOnTheMap = { ...local, propDensityMultiplier: undefined };
    const span = 2 * LOCAL_REGION_RADIUS + 1;

    const localTrees = treesIn(local);
    const mapTrees = treesIn(asOnTheMap);

    expect(localTrees).toBeGreaterThan(0);
    expect(localTrees * span).toBeGreaterThan(mapTrees * 0.6);
    expect(localTrees * span).toBeLessThan(mapTrees * 1.4);
  });
});

describe("the map hex a local-view hex shows", () => {
  // A Frontier realm's local centre sits off the map on an odd row; its day's site can stand on either parity.
  const localCenter = { col: 4294967290, row: 4294967293 };

  it.each([
    { col: 40, row: 12 },
    { col: 40, row: 13 },
    { col: -7, row: -3 },
  ])("is the site's neighbour in the same direction, for a site at $col,$row", (site) => {
    const shown = getLocalHexDisk(localCenter, 2).map((hex) => resolveLocalHexOnMap(localCenter, hex, site));
    expect(shown).toEqual(getLocalHexDisk(site, 2).map(({ col, row }) => ({ col, row })));
  });

  it("is the local hex itself where the view's centre is the structure's own tile", () => {
    const center = { col: 7, row: 3 };
    for (const { col, row } of getLocalHexDisk(center, 2)) {
      expect(resolveLocalHexOnMap(center, { col, row }, center)).toEqual({ col, row });
    }
  });
});

describe("a realm's walled ground", () => {
  it("keeps every tree off the realm's board, its lanes and its gate", () => {
    const castle = { col: 0, row: 0 };
    const boardRadius = 3;
    const cells = getLocalHexDisk(castle, 10).map(({ col, row }) => ({
      biome: BiomeType.Taiga,
      col,
      explored: true,
      occupied: col === castle.col && row === castle.row,
      previewBiome: BiomeType.Taiga,
      row,
    }));
    const realm = { castle, boardRadius, built: [], paved: [], paving: 2 };
    const request = createHexceptionTerrainRequest(cells, NEUTRAL_BIOME_CLIMATE, "local-realm", realm);
    const village = createHexceptionVillage(realm);
    const centre = terrainHexToWorld(village.centre.col, village.centre.row);
    const gate = { x: centre.x + village.gate.x, z: centre.z + village.gate.z };
    const trees = prepareTerrainPropInstances(request, new TerrainField(request)).filter(
      ({ archetype }) => getTerrainPropPlacementLayer(archetype) === "canopy",
    );
    const fromCastle = trees.map(({ worldX, worldZ }) => Math.hypot(worldX - centre.x, worldZ - centre.z));
    const fromGate = trees.map(({ worldX, worldZ }) => Math.hypot(worldX - gate.x, worldZ - gate.z));

    expect(trees.length).toBeGreaterThan(0);
    expect(Math.min(...fromCastle)).toBeGreaterThan(boardRadius * TERRAIN_HEX_HORIZONTAL_SPACING);
    expect(Math.min(...fromGate)).toBeGreaterThan(0.6);
  });
});
