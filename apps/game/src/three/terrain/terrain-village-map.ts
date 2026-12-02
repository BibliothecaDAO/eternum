import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, Vector2 } from "three";
import { uniform } from "three/tsl";
import type { HexPosition } from "@bibliothecadao/types";
import { BIOME_MAP_SIZE, biomeMapTexel } from "./terrain-biome-map";
import { terrainHexToWorld } from "./terrain-coordinates";
import type { TerrainVillage } from "./terrain-types";

export const VILLAGE_CELL = 1;
export const VILLAGE_PAVED = 2;

export class TerrainVillageMap {
  readonly texture: DataTexture;
  readonly centre = uniform(new Vector2());
  readonly gate = uniform(new Vector2());
  readonly paving = uniform(-1, "float");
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
    for (const cell of village?.cells ?? []) {
      const at = biomeMapTexel(cell.col - origin.col, cell.row - origin.row) * 4;
      this.texels[at] = VILLAGE_CELL | (cell.paved ? VILLAGE_PAVED : 0);
      this.texels[at + 1] = cell.lanes;
    }
    this.texture.needsUpdate = true;
    const centre = village ? terrainHexToWorld(village.centre.col, village.centre.row) : null;
    this.centre.value.set(centre?.x ?? 0, centre?.z ?? 0);
    this.gate.value.set((centre?.x ?? 0) + (village?.gate.x ?? 0), (centre?.z ?? 0) + (village?.gate.z ?? 0));
    this.paving.value = village?.paving ?? -1;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
