import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { ivec2, positionWorld, textureLoad, uniform } from "three/tsl";
import { groundAtPoint, groundPaint } from "../terrain/terrain-ground-node";

const FALLBACK_BIOME_MAP = createFallbackBiomeMap();
const activeBiomeMap = textureLoad(FALLBACK_BIOME_MAP, ivec2(0, 0));
const activeBiomeMapReady = uniform(0, "float");
const activeBiomeMapStack: Texture[] = [];

function createFallbackBiomeMap(): DataTexture {
  const map = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  map.name = "terrain-biome-map-fallback";
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

function syncActiveBiomeMap(): void {
  activeBiomeMap.value = activeBiomeMapStack.at(-1) ?? FALLBACK_BIOME_MAP;
  activeBiomeMapReady.value = activeBiomeMapStack.length > 0 ? 1 : 0;
}

export function setActiveTerrainBiomeMap(biomeMap: Texture): void {
  const existing = activeBiomeMapStack.indexOf(biomeMap);
  if (existing !== -1) activeBiomeMapStack.splice(existing, 1);
  activeBiomeMapStack.push(biomeMap);
  syncActiveBiomeMap();
}

export function clearActiveTerrainBiomeMap(biomeMap: Texture): void {
  const existing = activeBiomeMapStack.indexOf(biomeMap);
  if (existing === -1) return;
  activeBiomeMapStack.splice(existing, 1);
  syncActiveBiomeMap();
}

export function tintAtStructureFoot(fallback: Node<"vec3">) {
  const { biome } = groundAtPoint(activeBiomeMap, positionWorld.xz.mul(activeBiomeMapReady));
  return biome.greaterThan(0.5).select(groundPaint(biome), fallback);
}
