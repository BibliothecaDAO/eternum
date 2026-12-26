import type { BiomeClimateConfig } from "@bibliothecadao/eternum";
import { BiomeType, BiomeTypeToId, getNeighborHexes } from "@bibliothecadao/types/terrain";
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";

import type { HexPosition } from "@bibliothecadao/types";

import { EVERY_LAYER_BIOME, LAYER_BIOME_LOOKS, layerBiomeAt, layerOfSurface, type LayerBiome } from "./layer-biomes";
import { TERRAIN_BIOME_GROUNDS, TERRAIN_GROUNDS, type TerrainGround } from "./terrain-palette";

export const BIOME_MAP_SIZE = 256;
export const BIOMES_BY_ID: readonly BiomeType[] = Object.values(BiomeType).toSorted(
  (a, b) => BiomeTypeToId[a] - BiomeTypeToId[b],
);

export const layerBiomePaint = (biome: LayerBiome): number => BIOMES_BY_ID.length + EVERY_LAYER_BIOME.indexOf(biome);

export const groundNumber = (ground: TerrainGround): number => TERRAIN_GROUNDS.indexOf(ground);

export function biomeMapTexel(col: number, row: number): number {
  const wrap = (value: number) => ((value % BIOME_MAP_SIZE) + BIOME_MAP_SIZE) % BIOME_MAP_SIZE;
  return wrap(row) * BIOME_MAP_SIZE + wrap(col);
}

export class TerrainBiomeMap {
  readonly texture: DataTexture;
  private readonly texels = new Uint8Array(BIOME_MAP_SIZE * BIOME_MAP_SIZE * 4);

  constructor() {
    this.texture = new DataTexture(this.texels, BIOME_MAP_SIZE, BIOME_MAP_SIZE, RGBAFormat, UnsignedByteType);
    this.texture.name = "terrain-biome-map";
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  write(
    cells: Iterable<{ col: number; row: number; biome: BiomeType | null; surfacePresentation?: unknown }>,
    origin: HexPosition,
  ): void {
    const written: HexPosition[] = [];
    for (const { col, row, biome, surfacePresentation } of cells) {
      if (biome === null || layerOfSurface(surfacePresentation) !== null) continue;
      const at = { col: col - origin.col, row: row - origin.row };
      this.writeCell(at, BiomeTypeToId[biome], TERRAIN_BIOME_GROUNDS[biome]);
      written.push(at);
    }
    this.markWhereGroundsMeet(written);
  }

  writeLayers(
    cells: Iterable<{ col: number; row: number; surfacePresentation?: unknown }>,
    origin: HexPosition,
    mapCenter: number,
    climate: BiomeClimateConfig,
  ): void {
    const written: HexPosition[] = [];
    for (const { col, row, surfacePresentation } of cells) {
      const layer = layerOfSurface(surfacePresentation);
      if (!layer) continue;
      const biome = layerBiomeAt(layer, col + mapCenter, row + mapCenter, climate);
      const at = { col: col - origin.col, row: row - origin.row };
      this.writeCell(at, layerBiomePaint(biome), LAYER_BIOME_LOOKS[biome].ground);
      written.push(at);
    }
    this.markWhereGroundsMeet(written);
  }

  private writeCell({ col, row }: HexPosition, biome: number, ground: TerrainGround): void {
    const at = biomeMapTexel(col, row) * 4;
    this.texels[at] = biome;
    this.texels[at + 1] = groundNumber(ground);
  }

  private markWhereGroundsMeet(written: readonly HexPosition[]): void {
    if (written.length === 0) return;
    const touched = new Map(
      written
        .flatMap((cell) => [cell, ...getNeighborHexes(cell.col, cell.row)])
        .map((cell) => [biomeMapTexel(cell.col, cell.row), cell]),
    );
    for (const [at, { col, row }] of touched) {
      const own = this.read(col, row);
      const isSea = ({ ground }: { ground: number }) => ground === groundNumber("water");
      const others = getNeighborHexes(col, row)
        .map((beside) => this.read(beside.col, beside.row))
        .filter(({ biome }) => biome !== 0 && biome !== own.biome);
      const isShore = own.biome !== 0 && others.some((beside) => isSea(beside) !== isSea(own));
      const meetsAnother = isShore || (!isSea(own) && others.length > 0);
      this.texels[at * 4 + 2] = meetsAnother ? 255 : 0;
      this.texels[at * 4 + 3] = isShore ? 255 : 0;
    }
    this.texture.needsUpdate = true;
  }

  read(
    col: number,
    row: number,
  ): { biome: number; ground: number; meetsAnother: boolean; isShore: boolean; written: boolean } {
    const at = biomeMapTexel(col, row) * 4;
    return {
      biome: this.texels[at],
      ground: this.texels[at + 1],
      meetsAnother: this.texels[at + 2] !== 0,
      isShore: this.texels[at + 3] !== 0,
      written: this.texels[at] !== 0,
    };
  }

  dispose(): void {
    this.texture.dispose();
  }
}
