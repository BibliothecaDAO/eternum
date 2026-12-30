import { RealmLevels } from "@bibliothecadao/types";
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector2 } from "three";
import { uniform } from "three/tsl";
import gsap from "gsap";
import { terrainHexToWorld, TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import type { TerrainVillage } from "./terrain-types";
import { groundNoiseAt } from "./ground-noise";
import { VILLAGE_GATE_ROAD } from "./village-lanes";

const SIZE = 256;
const FADE = 0.25;
const WATER = 3;
export const POND_DEPTH = 0.65;
type Point = TerrainVillage["yards"][number];

export class TerrainVillageMap {
  readonly texture: DataTexture;
  readonly centre = uniform(new Vector2());
  readonly span = uniform(1, "float");
  readonly paving = uniform(-1, "float");
  private readonly texels = new Uint8Array(SIZE * SIZE * 4);

  constructor() {
    this.texture = new DataTexture(this.texels, SIZE, SIZE, RGBAFormat, UnsignedByteType);
    this.texture.name = "terrain-village-map";
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  write(village: TerrainVillage | undefined, animate = false): void {
    gsap.killTweensOf(this.paving);
    if (!village) {
      this.paving.value = -1;
      return;
    }
    const centre = terrainHexToWorld(village.centre.col, village.centre.row);
    this.centre.value.set(centre.x, centre.z);
    this.span.value = 2 * (Math.hypot(village.gate.x, village.gate.z) + VILLAGE_GATE_ROAD.length + 1);
    this.texels.fill(0);
    this.plots(village.yards, 0);
    this.plots(village.fields, 2);
    if (village.pastures) this.plots(village.pastures, 2, 0.12);
    if (village.ponds) this.plots(village.ponds, WATER);
    const gateZ = centre.z + village.gate.z;
    for (const { from, to, width } of village.roads) {
      const end = to.z > gateZ + VILLAGE_GATE_ROAD.length / 2 ? { x: to.x, z: centre.z + this.span.value / 2 } : to;
      this.stroke(from, end, width, 1);
    }
    if (village.rails?.length) this.grassInside(village.rails);
    this.texture.needsUpdate = true;
    this.paving.value = village.paving >= RealmLevels.Kingdom ? 1 : 0;
    if (animate && village.paving === RealmLevels.Kingdom)
      gsap.fromTo(this.paving, { value: 0 }, { value: 1, duration: 0.9, ease: "none" });
  }

  private grassInside(rails: NonNullable<TerrainVillage["rails"]>) {
    const scale = SIZE / this.span.value;
    for (let row = 0; row < SIZE; row++) {
      const z = this.centre.value.y + (row + 0.5 - SIZE / 2) / scale;
      const cuts: number[] = [];
      for (const { a, dx, dz } of rails) {
        if (a.z > z === a.z + dz > z) continue;
        cuts.push((a.x + (dx * (z - a.z)) / dz - this.centre.value.x) * scale + SIZE / 2);
      }
      cuts.sort((a, b) => a - b);
      for (let i = 1; i < cuts.length; i += 2) {
        for (let col = Math.floor(cuts[i - 1]!); col < cuts[i]!; col++) {
          const pixel = (row * SIZE + col) * 4;
          this.texels[pixel] = this.texels[pixel + 1] = 0;
        }
      }
    }
  }

  private plots(points: readonly Point[], channel: number, width = 0.65) {
    for (const [index, point] of points.entries()) {
      this.stroke(point, point, width, channel);
      for (let j = 0; j < index; j++) {
        const other = points[j]!;
        if (Math.hypot(point.x - other.x, point.z - other.z) < TERRAIN_HEX_HORIZONTAL_SPACING + 0.01)
          this.stroke(point, other, Math.min(0.56, width), channel);
      }
    }
  }

  private stroke(from: Point, to: Point, width: number, channel: number) {
    const scale = SIZE / this.span.value;
    const x = (from.x - this.centre.value.x) * scale + SIZE / 2 - 0.5;
    const z = (from.z - this.centre.value.y) * scale + SIZE / 2 - 0.5;
    const dx = (to.x - from.x) * scale;
    const dz = (to.z - from.z) * scale;
    const lengthSq = dx * dx + dz * dz;
    const fade = channel === WATER ? POND_DEPTH : FADE;
    const reach = (width + fade) * scale;
    const left = Math.max(0, Math.floor(x + Math.min(0, dx) - reach));
    const top = Math.max(0, Math.floor(z + Math.min(0, dz) - reach));
    const right = Math.min(SIZE - 1, x + Math.max(0, dx) + reach);
    const bottom = Math.min(SIZE - 1, z + Math.max(0, dz) + reach);
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const t = lengthSq ? Math.max(0, Math.min(1, ((col - x) * dx + (row - z) * dz) / lengthSq)) : 0;
        const distance = Math.hypot(col - x - dx * t, row - z - dz * t);
        const at = (row * SIZE + col) * 4 + channel;
        let depth = reach - distance;
        if (channel === WATER && Math.abs(depth - fade * scale) < 0.25 * scale) {
          const u = col / scale,
            v = row / scale;
          depth += scale * (0.1 * groundNoiseAt(u * 3, v * 3) + 0.04 * groundNoiseAt(u * 6, v * 6));
        }
        const strength = Math.min(255, Math.round((depth * 255) / (2 * fade * scale)));
        this.texels[at] = Math.max(this.texels[at]!, strength);
      }
    }
  }

  dispose(): void {
    gsap.killTweensOf(this.paving);
    this.texture.dispose();
  }
}
