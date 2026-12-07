import { TileOccupier } from "@bibliothecadao/types";
import type { StructureSpatialRenderable, WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import { describe, expect, it } from "vitest";
import { followMinimapTiles, type MinimapTile } from "./hex-minimap";

type Projection = Pick<WorldSpatialProjection, "getTiles" | "getStructures">;

const exploredTile = (col: number, row: number) => ({
  kind: "tile" as const,
  spatialId: `tile:0:${col}:${row}` as const,
  hexCoords: { alt: false, col, row },
  biome: 3,
  occupierId: 0,
  occupierType: TileOccupier.None,
  occupierIsStructure: false,
  rewardExtracted: false,
});

const followed = (projection: Projection) => {
  let tiles: MinimapTile[] = [];
  followMinimapTiles(
    {
      ...projection,
      getTileAtHex: () => undefined,
      getStructuresAtHex: () => [],
      subscribeTiles: () => () => {},
      subscribeStructures: () => () => {},
    },
    false,
    (next) => (tiles = next),
  );
  return tiles;
};

describe("minimap tiles", () => {
  it("marks a Frontier realm on the site it is raised on, where no tile carries it", () => {
    const projection: Projection = {
      getTiles: () => [exploredTile(2851, 8450)],
      getStructures: () => [
        {
          kind: "structure",
          spatialId: "entity:2784",
          entityId: 2784,
          reserved: false,
          hexCoords: { alt: false, col: 2850, row: 8450 },
          occupierType: TileOccupier.RealmRegularLevel1,
        },
      ],
    };

    expect(followed(projection)).toEqual([
      expect.objectContaining({ col: 2851, row: 8450, biome: 3, occupier_is_structure: false }),
      expect.objectContaining({
        col: 2850,
        row: 8450,
        occupier_id: "2784",
        occupier_type: TileOccupier.RealmRegularLevel1,
        occupier_is_structure: true,
      }),
    ]);
  });
});

it("keeps an army visible on a cleared site's tile", () => {
  const projection: Projection = {
    getTiles: () => [{ ...exploredTile(40, 12), occupierId: 201, occupierType: TileOccupier.ExplorerKnightT1 }],
    getStructures: () => [
      {
        kind: "structure",
        spatialId: "entity:710",
        entityId: 710,
        reserved: false,
        clearedSite: true,
        hexCoords: { alt: false, col: 40, row: 12 },
        occupierType: TileOccupier.Camp,
      },
    ],
  };
  expect(followed(projection)).toEqual([
    {
      col: 40,
      row: 12,
      biome: 3,
      occupier_id: "201",
      occupier_type: TileOccupier.ExplorerKnightT1,
      occupier_is_structure: false,
    },
  ]);
});

it("follows the projection by reading again only the hexes a change touches", () => {
  const tiles = new Map([["40:12", exploredTile(40, 12)]]);
  const structures = new Map<string, StructureSpatialRenderable>();
  const listeners: Array<(changes: readonly never[]) => void> = [];
  const tileReads: string[] = [];
  const projection: Parameters<typeof followMinimapTiles>[0] = {
    getTiles: () => [...tiles.values()],
    getStructures: () => [...structures.values()],
    getTileAtHex: (hex) => {
      tileReads.push(`${hex.col}:${hex.row}`);
      return tiles.get(`${hex.col}:${hex.row}`);
    },
    getStructuresAtHex: (hex) => {
      const structure = structures.get(`${hex.col}:${hex.row}`);
      return structure ? [structure] : [];
    },
    subscribeTiles: (listener) => {
      listeners.push(listener as never);
      return () => {};
    },
    subscribeStructures: (listener) => {
      listeners.push(listener as never);
      return () => {};
    },
  };
  const published: MinimapTile[][] = [];
  followMinimapTiles(projection, false, (next) => published.push(next));

  const camp = {
    kind: "structure" as const,
    spatialId: "entity:710" as const,
    entityId: 710,
    reserved: false as const,
    hexCoords: { alt: false, col: 41, row: 12 },
    occupierType: TileOccupier.Camp,
  };
  tiles.set("41:12", exploredTile(41, 12));
  structures.set("41:12", camp);
  listeners[1]([{ kind: "structure", spatialId: camp.spatialId, current: camp }] as never);
  tiles.delete("40:12");
  listeners[0]([{ kind: "tile", spatialId: "tile:0:40:12", previous: exploredTile(40, 12) }] as never);

  expect(tileReads).toEqual(["41:12", "40:12"]);
  expect(published.map((tilesNow) => tilesNow.map(({ col, row, occupier_id }) => ({ col, row, occupier_id })))).toEqual(
    [
      [{ col: 40, row: 12, occupier_id: undefined }],
      [
        { col: 40, row: 12, occupier_id: undefined },
        { col: 41, row: 12, occupier_id: "710" },
      ],
      [{ col: 41, row: 12, occupier_id: "710" }],
    ],
  );
});
