import { BiomeType } from "@bibliothecadao/types/terrain";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  Sphere,
  Vector3,
  type Intersection,
  type Object3D,
  type Raycaster,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import type UniformNode from "three/src/nodes/core/UniformNode.js";
import type NodeMaterial from "three/src/materials/nodes/NodeMaterial.js";
import {
  attribute,
  cameraPosition,
  color,
  dot,
  float,
  hash,
  instanceIndex,
  mix,
  normalLocal,
  positionLocal,
  positionWorld,
  smoothstep,
  step,
  transformNormalToView,
  uv,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";

import { mapAnimationTime as time } from "../effects/endgame/state";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import { queueInstanceUpdate } from "../utils/instance-update-ranges";
import { releaseDrawnObject } from "../utils/release-drawn-object";
import { SNOW_FLAKES, type TerrainBlanketBuffers } from "./terrain-blanket";
import { GROUND_EMBER, GROUND_WIND, type TerrainBlanketKind } from "./terrain-dressing";
import { createBladeGeometry, createLeafGeometry, type TerrainDressedGroundBuffers } from "./terrain-ground-cover";
import { terrainBiomeTones } from "./terrain-palette";
import type { TerrainPropLod } from "./terrain-prop-catalog";
import type { TerrainScatterBuffers } from "./terrain-scatter";
import { TERRAIN_WATER_LEVEL } from "./terrain-water";

export interface TerrainDressingResources {
  materials: {
    blades: MeshStandardNodeMaterial;
    blankets: Record<TerrainBlanketKind, MeshStandardNodeMaterial>;
    leaves: MeshStandardNodeMaterial;
    snowFlakes: MeshBasicNodeMaterial;
    stones: MeshStandardNodeMaterial;
  };
  dispose: () => void;
}

interface MountedBlanketLayer {
  buffers: TerrainBlanketBuffers;
  filtered: boolean;
  lastOccupiedMask: Uint8Array | null;
  mesh: Mesh;
}

export interface MountedBlankets {
  blankets: MountedBlanketLayer[];
  group: Group;
}

export interface TerrainDressedGroundStats {
  groundCoverInstances: number;
  triangles: number;
}

export interface TerrainDressedUploadMetrics {
  instancesUploaded: number;
  poolRewrites: number;
}

interface PoolSyncState {
  masks: Array<Uint8Array | null>;
  pages: TerrainDressedGroundBuffers[];
}

interface ScatterPool {
  capacity: number;
  geometry: BufferGeometry;
  lastSync: PoolSyncState | null;
  mesh: InstancedMesh;
  sourceTriangles: number;
}

const DRESSING_POOL_CAPACITIES = {
  blades: 96_000,
  leaves: 48_000,
  snowFlakes: 8_000,
  stones: 8_000,
} as const;

const EMBER = vec3(...GROUND_EMBER);

export function createTerrainDressingResources(
  motion: UniformNode<"float", number>,
  applyReveal: (material: NodeMaterial) => void,
): TerrainDressingResources {
  const rockMaterial = createRockMaterial(motion);
  const blankets: Record<TerrainBlanketKind, MeshStandardNodeMaterial> = {
    beach: createBeachMaterial(),
    crag: rockMaterial,
    dunes: createDuneMaterial(),
    earth: createEarthMaterial(),
    rock: rockMaterial,
    snow: createSnowMaterial(motion),
  };
  const blades = createBladeMaterial(motion);
  const leaves = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.85, side: DoubleSide });
  leaves.name = "terrain-dressed-leaves";
  const stones = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 });
  stones.name = "terrain-dressed-stones";
  const snowFlakes = createFlakeMaterial(motion);

  const uniqueMaterials = new Set<NodeMaterial>([...Object.values(blankets), blades, leaves, stones, snowFlakes]);
  for (const material of uniqueMaterials) applyReveal(material);

  return {
    materials: { blades, blankets, leaves, snowFlakes, stones },
    dispose: () => {
      for (const material of uniqueMaterials) material.dispose();
    },
  };
}

export class TerrainDressedGroundPools {
  readonly object3d = new Group();
  private readonly blades: ScatterPool;
  private readonly leaves: ScatterPool;
  private readonly stones: ScatterPool;
  private readonly snowFlakes: ScatterPool;
  private readonly boundsBox = new Box3();
  private readonly cornerMin = new Vector3();
  private readonly cornerMax = new Vector3();
  private readonly metrics = { instancesUploaded: 0, poolRewrites: 0 };
  private lod: TerrainPropLod = "near";

  constructor(resources: TerrainDressingResources) {
    this.object3d.name = "terrain-dressed-pools";
    this.blades = createScatterPool(
      "terrain-dressed-blades",
      createBladeGeometry(),
      resources.materials.blades,
      DRESSING_POOL_CAPACITIES.blades,
      false,
    );
    this.leaves = createScatterPool(
      "terrain-dressed-leaves",
      createLeafGeometry(),
      resources.materials.leaves,
      DRESSING_POOL_CAPACITIES.leaves,
      false,
    );
    this.stones = createScatterPool(
      "terrain-dressed-stones",
      new IcosahedronGeometry(1, 0),
      resources.materials.stones,
      DRESSING_POOL_CAPACITIES.stones,
      true,
    );
    this.snowFlakes = createScatterPool(
      "terrain-dressed-snow-flakes",
      new IcosahedronGeometry(SNOW_FLAKES.size, 0),
      resources.materials.snowFlakes,
      DRESSING_POOL_CAPACITIES.snowFlakes,
      false,
    );
    this.object3d.add(this.blades.mesh, this.leaves.mesh, this.stones.mesh, this.snowFlakes.mesh);
  }

  setLod(lod: TerrainPropLod): void {
    if (lod === this.lod) return;
    this.lod = lod;
    for (const pool of this.allPools()) {
      pool.mesh.visible = lod === "near" && pool.mesh.count > 0;
    }
  }

  sync(
    pages: Iterable<TerrainDressedGroundBuffers | null | undefined>,
    isOccupied: (col: number, row: number) => boolean,
  ): void {
    const active: TerrainDressedGroundBuffers[] = [];
    for (const page of pages) {
      if (page) active.push(page);
    }
    this.syncPool(this.blades, active, (page) => page.blades, isOccupied);
    this.syncPool(this.leaves, active, (page) => page.leaves, isOccupied);
    this.syncPool(this.stones, active, (page) => page.stones, isOccupied);
    this.syncPool(this.snowFlakes, active, (page) => page.snowFlakes, isOccupied);
  }

  getStats(): TerrainDressedGroundStats {
    if (!this.object3d.visible || this.lod !== "near") {
      return { groundCoverInstances: 0, triangles: 0 };
    }
    let groundCoverInstances = 0;
    let triangles = 0;
    for (const pool of this.allPools()) {
      if (!pool.mesh.visible) continue;
      groundCoverInstances += pool.mesh.count;
      triangles += pool.mesh.count * pool.sourceTriangles;
    }
    return { groundCoverInstances, triangles };
  }

  getMetrics(): TerrainDressedUploadMetrics {
    return { ...this.metrics };
  }

  dispose(): void {
    for (const pool of this.allPools()) {
      pool.geometry.dispose();
      pool.mesh.dispose();
      pool.lastSync = null;
    }
    releaseDrawnObject(this.object3d);
    this.object3d.clear();
  }

  private allPools(): readonly ScatterPool[] {
    return [this.blades, this.leaves, this.stones, this.snowFlakes];
  }

  private syncPool(
    pool: ScatterPool,
    pages: readonly TerrainDressedGroundBuffers[],
    select: (page: TerrainDressedGroundBuffers) => TerrainScatterBuffers | null,
    isOccupied: (col: number, row: number) => boolean,
  ): void {
    const poolPages: TerrainDressedGroundBuffers[] = [];
    const masks: Array<Uint8Array | null> = [];
    let totalWanted = 0;
    for (const page of pages) {
      const buffers = select(page);
      if (!buffers || buffers.count === 0) continue;
      poolPages.push(page);
      masks.push(buildOccupiedMask(buffers.tileCoords, buffers.tileCoords.length / 2, isOccupied));
      totalWanted += buffers.count;
    }
    if (isPoolSyncUnchanged(pool.lastSync, poolPages, masks)) return;
    pool.lastSync = { masks, pages: poolPages };

    const { capacity, mesh } = pool;
    const dstMatrices = mesh.instanceMatrix.array as Float32Array;
    const dstColors = mesh.instanceColor?.array as Float32Array | undefined;
    const effectiveScale = totalWanted > capacity ? capacity / totalWanted : 1;
    this.boundsBox.makeEmpty();
    let written = 0;

    for (let pageIndex = 0; pageIndex < poolPages.length && written < capacity; pageIndex += 1) {
      const buffers = select(poolPages[pageIndex])!;
      const limit = scaledCount(buffers.count, effectiveScale);
      if (limit === 0) continue;
      const remaining = capacity - written;
      const occupied = masks[pageIndex];
      const before = written;

      if (!occupied) {
        const take = Math.min(limit, remaining);
        dstMatrices.set(buffers.matrices.subarray(0, take * 16), written * 16);
        if (dstColors) dstColors.set(buffers.colors.subarray(0, take * 3), written * 3);
        written += take;
      } else {
        for (let index = 0; index < limit && written < capacity; index += 1) {
          if (occupied[buffers.tileIndices[index]]) continue;
          const srcM = index * 16;
          const dstM = written * 16;
          for (let k = 0; k < 16; k += 1) dstMatrices[dstM + k] = buffers.matrices[srcM + k];
          if (dstColors) {
            const srcC = index * 3;
            const dstC = written * 3;
            dstColors[dstC] = buffers.colors[srcC];
            dstColors[dstC + 1] = buffers.colors[srcC + 1];
            dstColors[dstC + 2] = buffers.colors[srcC + 2];
          }
          written += 1;
        }
      }

      if (written > before) {
        this.cornerMin.set(...buffers.bounds.boxMin);
        this.cornerMax.set(...buffers.bounds.boxMax);
        this.boundsBox.expandByPoint(this.cornerMin);
        this.boundsBox.expandByPoint(this.cornerMax);
      }
    }

    mesh.count = written;
    mesh.visible = this.lod === "near" && written > 0;
    if (written > 0) {
      mesh.boundingSphere ??= new Sphere();
      this.boundsBox.getBoundingSphere(mesh.boundingSphere);
      queueInstanceUpdate(mesh.instanceMatrix, 0, written);
      if (mesh.instanceColor) queueInstanceUpdate(mesh.instanceColor, 0, written);
      this.metrics.poolRewrites += 1;
      this.metrics.instancesUploaded += written;
    }
  }
}

export function createMountedBlankets(
  buffers: TerrainDressedGroundBuffers | null | undefined,
  resources: TerrainDressingResources,
  isOccupied: (col: number, row: number) => boolean,
): MountedBlankets | null {
  if (!buffers || buffers.blankets.length === 0) return null;
  const group = new Group();
  group.name = "terrain-dressed-blankets";
  const blankets: MountedBlanketLayer[] = [];

  for (const blanket of buffers.blankets) {
    const mesh = createBlanketMesh(blanket, resources.materials.blankets[blanket.kind]);
    blankets.push({ buffers: blanket, filtered: false, lastOccupiedMask: null, mesh });
    group.add(mesh);
  }

  const mounted: MountedBlankets = { blankets, group };
  syncMountedBlankets(mounted, isOccupied);
  return mounted;
}

export function syncMountedBlankets(
  mounted: MountedBlankets | null,
  isOccupied: (col: number, row: number) => boolean,
): number {
  if (!mounted) return 0;
  let writes = 0;
  for (const layer of mounted.blankets) writes += syncBlanketLayer(layer, isOccupied);
  return writes;
}

export function getMountedBlanketStats(mounted: MountedBlankets | null): { triangles: number; vertices: number } {
  if (!mounted || !mounted.group.visible) return { triangles: 0, vertices: 0 };
  let triangles = 0;
  let vertices = 0;
  for (const { mesh } of mounted.blankets) {
    if (!mesh.visible) continue;
    const indexCount = mesh.geometry.getIndex()?.count ?? 0;
    const drawn = Math.min(indexCount, mesh.geometry.drawRange.count);
    triangles += drawn / 3;
    vertices += mesh.geometry.getAttribute("position")?.count ?? 0;
  }
  return { triangles, vertices };
}

function syncBlanketLayer(layer: MountedBlanketLayer, isOccupied: (col: number, row: number) => boolean): number {
  const { buffers, mesh } = layer;
  const tileCount = buffers.tileCoords.length / 2;
  const occupied = buildOccupiedMask(buffers.tileCoords, tileCount, isOccupied);
  const indexAttribute = mesh.geometry.getIndex();
  if (!indexAttribute) return 0;
  if (masksEqual(layer.lastOccupiedMask, occupied)) return 0;
  layer.lastOccupiedMask = occupied;
  if (!occupied) {
    if (layer.filtered) {
      (indexAttribute.array as Uint32Array).set(buffers.indices);
      indexAttribute.needsUpdate = true;
      layer.filtered = false;
      mesh.geometry.setDrawRange(0, buffers.indices.length);
      mesh.visible = buffers.indices.length > 0;
      return 1;
    }
    mesh.geometry.setDrawRange(0, buffers.indices.length);
    mesh.visible = buffers.indices.length > 0;
    return 0;
  }
  if (indexAttribute.array === buffers.indices) {
    indexAttribute.array = new Uint32Array(buffers.indices);
  }
  const target = indexAttribute.array as Uint32Array;
  let written = 0;
  for (let tile = 0; tile < tileCount; tile += 1) {
    if (occupied[tile]) continue;
    const start = tile * buffers.indicesPerTile;
    target.set(buffers.indices.subarray(start, start + buffers.indicesPerTile), written);
    written += buffers.indicesPerTile;
  }
  indexAttribute.needsUpdate = true;
  mesh.geometry.setDrawRange(0, written);
  mesh.visible = written > 0;
  layer.filtered = true;
  return 1;
}

function masksEqual(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function isPoolSyncUnchanged(
  previous: PoolSyncState | null,
  pages: readonly TerrainDressedGroundBuffers[],
  masks: readonly (Uint8Array | null)[],
): boolean {
  if (!previous || previous.pages.length !== pages.length) return false;
  for (let index = 0; index < pages.length; index += 1) {
    if (previous.pages[index] !== pages[index]) return false;
    if (!masksEqual(previous.masks[index], masks[index])) return false;
  }
  return true;
}

function buildOccupiedMask(
  tileCoords: Int32Array,
  tileCount: number,
  isOccupied: (col: number, row: number) => boolean,
): Uint8Array | null {
  let mask: Uint8Array | null = null;
  for (let tile = 0; tile < tileCount; tile += 1) {
    if (!isOccupied(tileCoords[tile * 2], tileCoords[tile * 2 + 1])) continue;
    mask ??= new Uint8Array(tileCount);
    mask[tile] = 1;
  }
  return mask;
}

function createBlanketMesh(buffers: TerrainBlanketBuffers, material: MeshStandardNodeMaterial): Mesh {
  const geometry = new BufferGeometry();
  geometry.name = `terrain-dressed-${buffers.kind}`;
  geometry.setAttribute("position", new BufferAttribute(buffers.positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(buffers.normals, 3));
  geometry.setAttribute("blanketDepth", new BufferAttribute(buffers.depths, 1));
  geometry.setAttribute("blanketSwell", new BufferAttribute(buffers.swells, 1));
  geometry.setAttribute("blanketSeam", new BufferAttribute(buffers.seams, 1));
  geometry.setAttribute("color", new BufferAttribute(buffers.colors, 3));
  geometry.setAttribute("blanketGlow", new BufferAttribute(buffers.glows, 1));
  geometry.setIndex(new BufferAttribute(buffers.indices, 1));
  geometry.setDrawRange(0, buffers.indices.length);
  geometry.boundingBox = new Box3(new Vector3(...buffers.bounds.boxMin), new Vector3(...buffers.bounds.boxMax));
  geometry.boundingSphere = new Sphere(new Vector3(...buffers.bounds.sphereCenter), buffers.bounds.sphereRadius);

  const mesh = new Mesh(geometry, material);
  mesh.name = `terrain-dressed-${buffers.kind}`;
  mesh.receiveShadow = true;
  mesh.raycast = disableRaycast;
  return mesh;
}

function createScatterPool(
  name: string,
  geometry: BufferGeometry,
  material: NodeMaterial,
  capacity: number,
  shadows: boolean,
): ScatterPool {
  const mesh = createInstancedMesh(geometry, material, capacity);
  mesh.name = name;
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  mesh.count = 0;
  mesh.visible = false;
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  mesh.raycast = disableRaycast;
  const sourceTriangles = (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
  return { capacity, geometry, lastSync: null, mesh, sourceTriangles };
}

function scaledCount(fullCount: number, densityScale: number): number {
  if (densityScale >= 1) return fullCount;
  if (densityScale <= 0) return 0;
  return Math.max(1, Math.round(fullCount * densityScale));
}

function disableRaycast(raycaster: Raycaster, intersects: Intersection<Object3D>[]): void {
  void raycaster;
  void intersects;
}

function createBladeMaterial(motion: UniformNode<"float", number>): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.9, side: DoubleSide });
  material.name = "terrain-dressed-blades";
  const up = uv().y;
  const gust = time.mul(1.8).add(positionLocal.x.mul(1.1)).add(positionLocal.z.mul(0.8));
  const sway = vec3(gust.sin().mul(0.045), 0, gust.mul(0.7).cos().mul(0.03)).mul(motion);
  material.positionNode = positionLocal.add(sway.mul(up.mul(up)));
  material.colorNode = mix(vec3(0.5, 0.56, 0.48), vec3(1.2, 1.16, 1), up);
  material.normalNode = transformNormalToView(vec3(0, 1, 0));
  return material;
}

function blanketColour(biome: BiomeType, brightest: "body" | "light") {
  const tones = terrainBiomeTones(biome);
  const depth = attribute<"float">("blanketDepth", "float");
  const swell = attribute<"float">("blanketSwell", "float");
  const lit = mix(color(tones.shadow), color(tones[brightest]), smoothstep(0.15, 0.85, swell));
  return { depth, colour: mix(color(tones.shadow), lit, smoothstep(0.1, 0.9, depth)) };
}

function createSnowMaterial(motion: UniformNode<"float", number>): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.55 });
  material.name = "terrain-dressed-snow";
  const { depth, colour } = blanketColour(BiomeType.Snow, "body");
  material.colorNode = colour.mul(0.9);
  const grain = positionWorld.xz.mul(70).floor();
  const glint = step(0.994, hash(grain.x.mul(127.1).add(grain.y.mul(311.7))));
  const twinkle = time.mul(2.4).mul(motion).add(grain.x.add(grain.y)).sin().mul(0.5).add(0.5);
  const near = smoothstep(16, 6, cameraPosition.distance(positionWorld));
  material.emissiveNode = vec3(0.9, 0.95, 1).mul(glint).mul(twinkle).mul(near).mul(depth);
  return material;
}

function createDuneMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.92 });
  material.name = "terrain-dressed-dunes";
  const { depth, colour } = blanketColour(BiomeType.SubtropicalDesert, "light");
  const lee = attribute<"float">("blanketSeam", "float");
  const ripples = windRipples(46, attribute<"float">("blanketSwell", "float").mul(11));
  material.colorNode = colour.mul(lee.mul(0.16).oneMinus()).mul(ripples.tone.mul(0.03).mul(depth).add(1));
  material.normalNode = rippledNormal(ripples.lean.mul(0.2).mul(depth).mul(lee.mul(0.7).oneMinus()));
  return material;
}

function createBeachMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0 });
  material.name = "terrain-dressed-beach";
  const { depth, colour } = blanketColour(BiomeType.Beach, "light");
  const wet = smoothstep(TERRAIN_WATER_LEVEL + 0.16, TERRAIN_WATER_LEVEL + 0.03, positionWorld.y);
  const ripples = windRipples(64, positionWorld.x.mul(0.9).sin().mul(2.5));
  material.colorNode = colour.mul(mix(1, 0.7, wet));
  material.roughnessNode = mix(0.9, 0.3, wet);
  material.normalNode = rippledNormal(ripples.lean.mul(0.1).mul(depth).mul(wet.oneMinus()));
  return material;
}

function windRipples(wavesPerRadius: number, bend: Node<"float">) {
  const wind = vec2(GROUND_WIND.x, GROUND_WIND.z);
  const across = dot(positionWorld.xz, vec2(-GROUND_WIND.z, GROUND_WIND.x));
  const meander = across.mul(1.7).sin().mul(2.6).add(across.mul(0.53).add(1.9).sin().mul(4.2));
  const phase = dot(positionWorld.xz, wind).mul(wavesPerRadius).add(bend).add(meander);
  const near = smoothstep(11, 5, cameraPosition.distance(positionWorld));
  return { lean: wind.mul(phase.cos()).mul(near), tone: phase.sin().mul(near) };
}

const rippledNormal = (lean: Node<"vec2">) =>
  transformNormalToView(normalLocal.add(vec3(lean.x, 0, lean.y)).normalize());

function createRockMaterial(motion: UniformNode<"float", number>): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({
    metalness: 0,
    roughness: 0.95,
    vertexColors: true,
  });
  material.name = "terrain-dressed-rock";
  const breathe = time.mul(0.9).mul(motion).add(positionWorld.x.add(positionWorld.z).mul(1.7)).sin().mul(0.3).add(0.7);
  material.emissiveNode = EMBER.mul(attribute<"float">("blanketGlow", "float")).mul(breathe);
  return material;
}

function createEarthMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95, vertexColors: true });
  material.name = "terrain-dressed-earth";
  return material;
}

function createFlakeMaterial(motion: UniformNode<"float", number>): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.9 });
  material.name = "terrain-dressed-snow-flakes";
  const beat = hash(instanceIndex);
  const fallen = time.mul(SNOW_FLAKES.fall).mul(motion).add(beat.mul(SNOW_FLAKES.ceiling)).mod(SNOW_FLAKES.ceiling);
  const sway = time.mul(0.8).mul(motion).add(beat.mul(40));
  material.positionNode = positionLocal.add(
    vec3(sway.sin().mul(SNOW_FLAKES.drift), fallen.negate(), sway.mul(0.7).cos().mul(SNOW_FLAKES.drift)),
  );
  material.colorNode = vec3(0.62, 0.74, 0.92);
  material.opacityNode = smoothstep(0, 0.25, fallen).mul(
    smoothstep(float(SNOW_FLAKES.ceiling), SNOW_FLAKES.ceiling - 0.3, fallen),
  );
  return material;
}
