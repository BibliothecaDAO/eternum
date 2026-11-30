import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";
import type { HexPosition } from "@bibliothecadao/types";
import { BIOME_MAP_SIZE, biomeMapTexel } from "./terrain-biome-map";
import type { TerrainVillage } from "./terrain-types";

export const VILLAGE_CELL = 1;
export const VILLAGE_BUILT = 2;

export class TerrainVillageMap {
  readonly texture: DataTexture;
  private readonly texels = new Uint8Array(BIOME_MAP_SIZE * BIOME_MAP_SIZE * 4);

  constructor() {
    this.texture = new DataTexture(this.texels, BIOME_MAP_SIZE, BIOME_MAP_SIZE, RGBAFormat, UnsignedByteType);
    this.texture.name = "terrain-village-map";
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  write(village: TerrainVillage | undefined, origin: HexPosition): void {
    this.texels.fill(0);
    const paving = village?.paving ?? 0;
    for (const cell of village?.cells ?? []) {
      const at = biomeMapTexel(cell.col - origin.col, cell.row - origin.row) * 4;
      this.texels[at] = VILLAGE_CELL | (cell.built ? VILLAGE_BUILT : 0);
      this.texels[at + 1] = cell.lanes;
      this.texels[at + 2] = paving;
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
