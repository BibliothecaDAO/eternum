import { pollen, wave, gust } from "../effects/weather-nodes";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { queueInstanceUpdate } from "../utils/instance-update-ranges";
import { createInstancedMesh } from "../utils/create-instanced-mesh";
import {
  Box3,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  type Texture,
  Vector3,
} from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import {
  attribute,
  color,
  mix,
  normalGeometry,
  normalView,
  positionViewDirection,
  positionLocal,
  smoothstep,
  texture,
  uniform,
  vec3,
  vertexColor,
} from "three/tsl";
import type UniformNode from "three/src/nodes/core/UniformNode.js";

import { WORLD_CHUNK_CONFIG } from "../constants/world-chunk-config";
import { CANOPY_LIGHT } from "./terrain-canopy-light";
import { type LowFlora, loadLowFlora, loadTerrainPropCatalog } from "./terrain-prop-asset-cache";
import {
  type FloraShape,
  LOW_FLORA_SHAPES,
  SHIPPED_FLORA_IDS,
  TERRAIN_PROP_ARCHETYPE_IDS,
  getTerrainPropRole,
  isShippedFloraId,
  isTerrainGroundCover,
  isTerrainPropVisibleAtLod,
  TERRAIN_PROP_PAGE_SLOT_CAPACITY,
  type TerrainPropArchetypeId,
  type TerrainPropLod,
} from "./terrain-prop-catalog";
import type { TerrainPropView } from "./terrain-prop-view";
import type { TerrainPropInstance } from "./terrain-types";

/** Every pool holds bounded page ownership; live instances are packed into its drawn prefix. */
export const TERRAIN_PROP_POOL_PAGE_SLOTS = WORLD_CHUNK_CONFIG.visualPresentation.maxCompositePages;

const TERRAIN_PROP_ECOLOGY_ATTRIBUTE = "terrainPropEcology";
const ECOLOGY_FLOATS = 4;
const TERRAIN_PROP_GLOW_ATTRIBUTE = "terrainPropGlow";
const TERRAIN_PROP_PLANT_ATTRIBUTE = "terrainPropPlant";
const BAKED_PLANT_ATTRIBUTES = ["_wind_bend", "_wind_weight", "_glow"] as const;
const GLOW_FLOATS = 3;
const GLOW_INTENSITY = 1.2;
const WIND_SWAY_SHARE = 0.05;
const LIGHT_FROM = 9;
const FAR_FROM = 15;
export const SHADOW_ONLY_LAYER = 1;
const EMPTY_INSTANCES: readonly TerrainPropInstance[] = Object.freeze([]);

export interface TerrainPropPoolStats {
  groundCoverInstances: number;
  instances: number;
  triangles: number;
}

export interface TerrainPropPoolMetrics {
  /** Instance matrices uploaded by page writes, including relocated live instances. */
  instancesUploaded: number;
  pageWrites: number;
  /** Unused instances inside the submitted draw range; packed pools keep this at zero. */
  paddingInstances: number;
}

type Planted = TerrainPropInstance & { exposure?: number };

interface PropPoolSlot {
  bounds: Box3;
  count: number;
  pageKey: string | null;
  radius: number;
}

const WHOLE = ["near"] as const;
const LIGHT = ["light"] as const;
const FLAT = ["far"] as const;
const FLAT_WITH_SHADOW = ["far", "shadow"] as const;

interface PropPool {
  archetype: TerrainPropArchetypeId;
  casts: boolean;
  catalogRadius: number;
  ecology: InstancedBufferAttribute;
  glow: InstancedBufferAttribute;
  geometry: BufferGeometry;
  mesh: InstancedMesh;
  slotCapacity: number;
  slots: PropPoolSlot[];
  source: Mesh;
}

type PropShape = FloraShape | "shadow";
type PoolKey = `${TerrainPropArchetypeId}/${PropShape}`;

export class TerrainPropPools {
  readonly object3d = new Group();
  private readonly pools = new Map<PoolKey, PropPool>();
  private readonly rigidMaterial = createTerrainPropMaterial(false);
  private readonly windStrength = uniform(1, "float");
  private readonly windMaterial = createTerrainPropMaterial(true, this.windStrength);
  private readonly matrix = new Matrix4();
  private readonly tint = new Color();
  private readonly position = new Vector3();
  private readonly quaternion = new Quaternion();
  private readonly scale = new Vector3();
  private readonly up = new Vector3(0, 1, 0);
  private readonly extent = new Box3();
  private readonly metrics = { instancesUploaded: 0, pageWrites: 0 };
  private lod: TerrainPropLod = "near";

  private readonly farMaterial: MeshStandardNodeMaterial | null;

  private constructor(
    private readonly catalogScene: Group,
    private readonly lowFlora: LowFlora | null,
    private readonly lightFrom: Vector3 | null,
    private readonly pageSlots: number,
  ) {
    this.object3d.name = "terrain-prop-pools";
    this.rigidMaterial.name = "terrain-props-rigid";
    this.windMaterial.name = "terrain-props-wind";
    TERRAIN_PROP_ARCHETYPE_IDS.forEach((archetype) =>
      this.createPool(archetype, "near", this.requireCatalogMesh(archetype)),
    );
    this.farMaterial = lowFlora && createTerrainPropMaterial(true, this.windStrength, lowFlora.picture);
    if (lowFlora) this.createLowPools(lowFlora.scene);
  }

  static async load(
    lightFrom: Vector3 | null = null,
    pageSlots = TERRAIN_PROP_POOL_PAGE_SLOTS,
  ): Promise<TerrainPropPools> {
    const [catalog, lowFlora] = await Promise.all([loadTerrainPropCatalog(), lightFrom && loadLowFlora()]);
    return new TerrainPropPools(catalog.scene, lowFlora, lightFrom, pageSlots);
  }

  /** Updates one page and shifts any following live ranges; unused capacity never enters a draw. */
  writePage(
    pageKey: string,
    instances: readonly TerrainPropInstance[],
    windAt?: (x: number, z: number) => number,
  ): void {
    const instancesByPool = new Map<PoolKey, Planted[]>();
    let bareSlots = TERRAIN_PROP_PAGE_SLOT_CAPACITY["dead-tree"];
    if (windAt) for (const tree of instances) if (tree.archetype === "dead-tree") bareSlots--;
    for (const original of instances) {
      const wind = windAt?.(original.worldX, original.worldZ) ?? 0;
      const instance = wind ? weatheredPlant(original, wind, bareSlots > 0) : original;
      if (!instance) continue;
      if (instance.archetype === "dead-tree" && instance.archetype !== original.archetype) bareSlots--;
      for (const shape of this.shapesOf(instance)) {
        const key: PoolKey = `${instance.archetype}/${shape}`;
        const held = instancesByPool.get(key);
        if (held) held.push(instance);
        else instancesByPool.set(key, [instance]);
      }
    }
    for (const [key, pool] of this.pools)
      this.writePageSlot(pool, pageKey, instancesByPool.get(key) ?? EMPTY_INSTANCES);
    this.metrics.pageWrites += 1;
  }

  isInView(instance: TerrainPropInstance, view: TerrainPropView): boolean {
    const { catalogRadius, mesh } = this.requirePool(instance.archetype);
    return view.shows(
      instance.worldX,
      instance.worldY,
      instance.worldZ,
      catalogRadius * instance.scale,
      mesh.castShadow,
    );
  }

  releasePage(pageKey: string): void {
    for (const pool of this.pools.values()) this.writePageSlot(pool, pageKey, EMPTY_INSTANCES);
  }

  setLod(lod: TerrainPropLod): void {
    if (lod === this.lod) return;
    this.lod = lod;
    this.pools.forEach((pool) => {
      const { archetype } = pool;
      pool.mesh.castShadow = pool.casts && lod === "near";
      pool.mesh.visible = pool.mesh.count > 0 && isTerrainPropVisibleAtLod(archetype, lod);
    });
  }

  setWindStrength(strength: number): void {
    this.windStrength.value = Math.min(1, Math.max(0, strength));
  }

  getStats(): TerrainPropPoolStats {
    let instances = 0;
    let groundCoverInstances = 0;
    let triangles = 0;
    this.pools.forEach((pool) => {
      if (!pool.mesh.visible) return;
      const count = countPoolInstances(pool);
      const geometry = pool.mesh.geometry;
      const sourceTriangles = (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;
      instances += count;
      if (isTerrainGroundCover(pool.archetype)) groundCoverInstances += count;
      triangles += sourceTriangles * count;
    });
    return { groundCoverInstances, instances, triangles };
  }

  getMetrics(): TerrainPropPoolMetrics {
    let paddingInstances = 0;
    this.pools.forEach((pool) => {
      if (pool.mesh.visible) paddingInstances += pool.mesh.count - countPoolInstances(pool);
    });
    return { ...this.metrics, paddingInstances };
  }

  dispose(): void {
    this.pools.forEach((pool) => {
      pool.mesh.dispose();
      pool.geometry.dispose();
    });
    this.pools.clear();
    this.object3d.clear();
    this.rigidMaterial.dispose();
    this.windMaterial.dispose();
    this.farMaterial?.dispose();
    if (this.lowFlora) disposeLowFlora(this.lowFlora);
  }

  private shapesOf({ archetype, worldX, worldY, worldZ }: TerrainPropInstance): readonly PropShape[] {
    if (!this.lightFrom || !isShippedFloraId(archetype)) return WHOLE;
    const { x, y, z } = this.lightFrom;
    const distance = Math.hypot(worldX - x, worldY - y, worldZ - z);
    if (distance < LIGHT_FROM) return WHOLE;
    if (distance < FAR_FROM) return LIGHT;
    return castsShadow(archetype) ? FLAT_WITH_SHADOW : FLAT;
  }

  private createLowPools(scene: Group): void {
    for (const archetype of SHIPPED_FLORA_IDS) {
      for (const shape of LOW_FLORA_SHAPES) {
        this.createPool(archetype, shape, requireMesh(scene, `${archetype}-a-${shape}`));
      }
      if (castsShadow(archetype)) this.createPool(archetype, "shadow", requireMesh(scene, `${archetype}-a-light`));
    }
  }

  private materialOf(archetype: TerrainPropArchetypeId, shape: PropShape): MeshStandardNodeMaterial {
    if (shape === "far" && this.farMaterial) return this.farMaterial;
    return getTerrainPropRole(archetype) === "rigid" ? this.rigidMaterial : this.windMaterial;
  }

  private createPool(archetype: TerrainPropArchetypeId, shape: PropShape, source: Mesh): void {
    const slotCapacity = TERRAIN_PROP_PAGE_SLOT_CAPACITY[archetype];
    const capacity = slotCapacity * this.pageSlots;
    const ecology = new InstancedBufferAttribute(new Float32Array(capacity * ECOLOGY_FLOATS), ECOLOGY_FLOATS);
    const glow = new InstancedBufferAttribute(new Float32Array(capacity * GLOW_FLOATS), GLOW_FLOATS);
    const geometry = createOwnedPropGeometry(source.geometry, ecology, glow);
    const mesh = createInstancedMesh(geometry, this.materialOf(archetype, shape), capacity, { coloured: true });
    mesh.name = `terrain-prop-pool:${archetype}${shape === "near" ? "" : `-${shape}`}`;
    mesh.count = 0;
    mesh.visible = false;
    // Canopy shadows anchor close forests; overview skips their extra geometry pass.
    const casts = shape !== "far" && castsShadow(archetype);
    mesh.castShadow = casts && this.lod === "near";
    if (shape === "shadow") mesh.layers.set(SHADOW_ONLY_LAYER);
    mesh.receiveShadow = true;
    mesh.raycast = disablePropRaycast;
    this.pools.set(`${archetype}/${shape}`, {
      archetype,
      casts,
      catalogRadius: resolveCatalogMeshRadius(source),
      ecology,
      geometry,
      glow,
      mesh,
      slotCapacity,
      slots: Array.from({ length: this.pageSlots }, createEmptySlot),
      source,
    });
    this.object3d.add(mesh);
  }

  private writePageSlot(pool: PropPool, pageKey: string, instances: readonly TerrainPropInstance[]): void {
    const { archetype } = pool;
    const slotIndex = instances.length > 0 ? acquireSlot(pool, archetype, pageKey) : findSlot(pool, pageKey);
    if (slotIndex === -1) return;
    requireSlotCapacity(pool, archetype, pageKey, instances.length);
    const slot = pool.slots[slotIndex];
    const start = pool.slots.slice(0, slotIndex).reduce((sum, entry) => sum + entry.count, 0);
    this.metrics.instancesUploaded += moveFollowingInstances(pool, start, slot.count, instances.length);
    this.metrics.instancesUploaded += this.writeSlotInstances(pool, start, slot, instances);
    slot.count = instances.length;
    slot.pageKey = instances.length > 0 ? pageKey : null;
    this.refreshPoolExtent(pool);
  }

  /** Writes only live instances after the surrounding ranges have been packed. */
  private writeSlotInstances(pool: PropPool, start: number, slot: PropPoolSlot, instances: readonly Planted[]): number {
    const { mesh, source } = pool;
    source.updateMatrix();
    slot.bounds.makeEmpty();
    slot.radius = 0;
    instances.forEach((instance, offset) => {
      const index = start + offset;
      this.position.set(instance.worldX, instance.worldY, instance.worldZ);
      slot.bounds.expandByPoint(this.position);
      this.quaternion.setFromAxisAngle(this.up, instance.yaw);
      this.scale.setScalar(instance.scale);
      this.matrix.compose(this.position, this.quaternion, this.scale);
      const exposure = instance.exposure ?? 0;
      this.matrix.elements[4] += instance.scale * exposure * 0.54;
      this.matrix.elements[5] *= 1 + exposure * 0.22;
      this.matrix.multiply(source.matrix);
      mesh.setMatrixAt(index, this.matrix);
      this.tint.setRGB(...instance.appearance.tint);
      mesh.setColorAt(index, this.tint.multiplyScalar(1 - exposure * 0.43));
      pool.ecology.setXYZW(
        index,
        instance.appearance.windAmplitude * (1 + exposure * 1.8),
        instance.appearance.moss,
        instance.appearance.snow,
        resolveWindPhase(instance.worldX, instance.worldZ),
      );
      pool.glow.setXYZ(index, ...instance.appearance.glow);
      slot.radius = Math.max(slot.radius, pool.catalogRadius * instance.scale * (1 + exposure * 0.6));
    });
    const written = instances.length;
    if (written === 0) return 0;
    queueInstanceUpdate(mesh.instanceMatrix, start, written);
    if (instances.length > 0) {
      queueInstanceUpdate(requireInstanceColor(mesh), start, instances.length);
      queueInstanceUpdate(pool.ecology, start, instances.length);
      queueInstanceUpdate(pool.glow, start, instances.length);
    }
    return written;
  }

  private refreshPoolExtent(pool: PropPool): void {
    let count = 0;
    let radius = 0;
    this.extent.makeEmpty();
    pool.slots.forEach((slot) => {
      if (slot.count === 0) return;
      count += slot.count;
      radius = Math.max(radius, slot.radius);
      this.extent.union(slot.bounds);
    });
    pool.mesh.count = count;
    pool.mesh.visible = count > 0 && isTerrainPropVisibleAtLod(pool.archetype, this.lod);
    if (count === 0) return;
    pool.mesh.boundingSphere = this.extent.getBoundingSphere(new Sphere());
    pool.mesh.boundingSphere.radius += radius;
  }

  private requirePool(archetype: TerrainPropArchetypeId): PropPool {
    const pool = this.pools.get(`${archetype}/near`);
    if (!pool) throw new Error(`Terrain prop pool is unavailable: ${archetype}`);
    return pool;
  }

  private requireCatalogMesh(archetype: TerrainPropArchetypeId): Mesh {
    return requireMesh(this.catalogScene, archetype);
  }
}

const castsShadow = (archetype: TerrainPropArchetypeId): boolean => getTerrainPropRole(archetype) === "canopy";

function requireMesh(scene: Group, name: string): Mesh {
  const object = scene.getObjectByName(name);
  if (!(object instanceof Mesh)) throw new Error(`Terrain prop catalog mesh is unavailable: ${name}`);
  return object;
}

function disposeLowFlora({ picture, scene }: LowFlora): void {
  picture.dispose();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    object.material.dispose();
  });
}

function moveFollowingInstances(pool: PropPool, start: number, previousCount: number, nextCount: number): number {
  const source = start + previousCount;
  const destination = start + nextCount;
  const count = pool.mesh.count - source;
  if (source === destination || count === 0) return 0;
  for (const attribute of [pool.mesh.instanceMatrix, requireInstanceColor(pool.mesh), pool.ecology, pool.glow]) {
    const size = attribute.itemSize;
    attribute.array.copyWithin(destination * size, source * size, (source + count) * size);
    queueInstanceUpdate(attribute, destination, count);
  }
  return count;
}

function createEmptySlot(): PropPoolSlot {
  return { bounds: new Box3(), count: 0, pageKey: null, radius: 0 };
}

function findSlot(pool: PropPool, pageKey: string): number {
  return pool.slots.findIndex((slot) => slot.pageKey === pageKey);
}

function acquireSlot(pool: PropPool, archetype: TerrainPropArchetypeId, pageKey: string): number {
  const existing = findSlot(pool, pageKey);
  if (existing !== -1) return existing;
  const free = pool.slots.findIndex((slot) => slot.pageKey === null);
  if (free === -1) {
    throw new Error(
      `Terrain prop pool ${archetype} holds ${pool.slots.length} pages and has no slot left for page ${pageKey}`,
    );
  }
  return free;
}

function requireSlotCapacity(pool: PropPool, archetype: TerrainPropArchetypeId, pageKey: string, count: number): void {
  if (count <= pool.slotCapacity) return;
  throw new Error(
    `Terrain page ${pageKey} needs ${count} ${archetype} props; a page slot holds ${pool.slotCapacity} ` +
      `(the pool holds ${pool.mesh.instanceMatrix.count} instances in ${pool.slots.length} slots)`,
  );
}

function countPoolInstances(pool: PropPool): number {
  return pool.slots.reduce((total, slot) => total + slot.count, 0);
}

function requireInstanceColor(mesh: InstancedMesh): InstancedBufferAttribute {
  if (!mesh.instanceColor) throw new Error(`Terrain prop pool ${mesh.name} has no instance colors to upload`);
  return mesh.instanceColor;
}

function createOwnedPropGeometry(
  source: BufferGeometry,
  ecology: InstancedBufferAttribute,
  glow: InstancedBufferAttribute,
): BufferGeometry {
  // World and local scenes share the catalog, but own their instance attributes and GPU buffer lifetimes.
  const geometry = source.clone();
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const height = bounds.max.y - bounds.min.y;
  if (!(height > 0)) throw new Error(`Terrain prop geometry ${source.name} has no measurable height`);
  geometry.setAttribute(TERRAIN_PROP_PLANT_ATTRIBUTE, packBakedPlant(source, height));
  for (const name of BAKED_PLANT_ATTRIBUTES) geometry.deleteAttribute(name);
  if (geometry.hasAttribute("uv")) geometry.deleteAttribute("color");
  geometry.setAttribute(TERRAIN_PROP_ECOLOGY_ATTRIBUTE, ecology);
  geometry.setAttribute(TERRAIN_PROP_GLOW_ATTRIBUTE, glow);
  return geometry;
}

function packBakedPlant(source: BufferGeometry, height: number): Float32BufferAttribute {
  const [bend, foliage, glow] = BAKED_PLANT_ATTRIBUTES.map((name) => {
    const baked = source.getAttribute(name);
    if (!baked) throw new Error(`Terrain prop geometry ${source.name} has no baked ${name}`);
    return baked;
  });
  const plant = new Float32Array(bend.count * 4);
  for (let index = 0; index < bend.count; index++) {
    plant.set([bend.getX(index), height, foliage.getX(index), glow.getX(index)], index * 4);
  }
  return new Float32BufferAttribute(plant, 4);
}

function weatheredPlant(plant: TerrainPropInstance, exposure: number, roomForBareTree: boolean): Planted | null {
  const { archetype, worldX, worldZ } = plant;
  if (getTerrainPropRole(archetype) === "rigid") return archetype === "dead-tree" ? { ...plant, exposure } : plant;
  if (exposure === 1) {
    const phase = resolveWindPhase(worldX, worldZ);
    if (phase < 0.25) return null;
    if (phase < 0.6 && roomForBareTree && castsShadow(archetype)) return { ...plant, archetype: "dead-tree", exposure };
  }
  return { ...plant, exposure };
}

function resolveWindPhase(worldX: number, worldZ: number): number {
  const wave = Math.sin(worldX * 12.9898 + worldZ * 78.233) * 43758.5453;
  return wave - Math.floor(wave);
}

function createTerrainPropMaterial(
  animated: boolean,
  windStrength: UniformNode<"float", number> = uniform(0, "float"),
  picture: Texture | null = null,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 1 });
  const plant = attribute<"vec4">(TERRAIN_PROP_PLANT_ATTRIBUTE, "vec4");
  const foliageWeight = plant.z.clamp(0, 1);
  const ecology = attribute<"vec4">("terrainPropEcology", "vec4");
  const verticality = normalGeometry.y.mul(normalGeometry.y).oneMinus().clamp(0, 1);
  const snowMask = ecology.z.mul(smoothstep(0.05, 0.85, normalGeometry.y)).mul(foliageWeight.mul(0.45).add(0.55));
  const mossMask = ecology.y.mul(verticality.mul(0.5).add(0.35)).mul(snowMask.mul(0.8).oneMinus()).clamp(0, 1);
  const mossyColor = mix(picture ? texture(picture).rgb : vertexColor().rgb, color("#627858"), mossMask.mul(0.48));
  const canopyLight = foliageWeight
    .mul(smoothstep(CANOPY_LIGHT.from, CANOPY_LIGHT.to, normalGeometry.y))
    .mul(CANOPY_LIGHT.share);
  const foliageColor = mix(mossyColor, color(CANOPY_LIGHT.colour), canopyLight);
  const rim = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(3).mul(foliageWeight).mul(0.4);
  const rimmedColor = mix(foliageColor, color("#d6ee8c"), rim);
  material.colorNode = mix(rimmedColor, color("#d8e0df"), snowMask.mul(0.78).clamp(0, 1));
  const baseGlow = attribute<"vec3">(TERRAIN_PROP_GLOW_ATTRIBUTE, "vec3").mul(plant.w.clamp(0, 1)).mul(GLOW_INTENSITY);
  const cap = smoothstep(-0.28, 0.6, normalGeometry.y).mul(plant.x.clamp(0.12, 1));
  const { front, safe } = wave();
  material.emissiveNode = baseGlow.add(vec3(1, 0.52, 0.08).mul(front).mul(safe).mul(pollen).mul(cap).mul(0.86));
  if (picture) {
    material.opacityNode = texture(picture).a;
    material.alphaTest = 0.5;
  }
  if (!animated) return material;

  const amplitude = plant.y.mul(WIND_SWAY_SHARE);
  const phase = time
    .mul(0.72)
    .add(positionLocal.x.mul(0.41))
    .add(positionLocal.z.mul(0.57))
    .add(ecology.w.mul(Math.PI * 2));
  const mainSway = phase.sin().mul(amplitude);
  const detailSway = phase.mul(1.73).add(plant.x.mul(2.4)).sin().mul(amplitude).mul(0.35);
  const displacement = plant.x.mul(ecology.x).mul(windStrength);
  material.positionNode = positionLocal.add(
    vec3(
      mainSway.mul(displacement).sub(plant.x.mul(gust).mul(windStrength).mul(0.18)),
      0,
      detailSway.mul(displacement),
    ),
  );
  return material;
}

function resolveCatalogMeshRadius(source: Mesh): number {
  source.updateMatrix();
  if (!source.geometry.boundingSphere) source.geometry.computeBoundingSphere();
  const sphere = source.geometry.boundingSphere;
  if (!sphere) return 0;
  const transformedCenter = sphere.center.clone().applyMatrix4(source.matrix);
  return transformedCenter.length() + sphere.radius * source.matrix.getMaxScaleOnAxis();
}

function disablePropRaycast(raycaster: unknown, intersects: unknown[]): void {
  void raycaster;
  void intersects;
}
