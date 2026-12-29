import { ringExposure } from "./map-rings";
import { GroundContacts } from "./ground-contacts";
import { mistAnimationTime } from "../effects/endgame/state";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import type { LayerPlace } from "@bibliothecadao/types";
import { createDeepFloorMaterial, DEEP_FLOOR, type DeepFloorUniforms } from "./deep-floor-material";
import type { BlitzEdgeUniforms } from "./blitz-edge";
import { layerOfSurface } from "./layer-biomes";
import { DEEP_SURFACE_CODE } from "./ethereal-depths";
import { TerrainWildlife } from "./terrain-wildlife";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import {
  BufferAttribute,
  BufferGeometry,
  Box3,
  Matrix4,
  Group,
  InstancedMesh,
  Mesh,
  Sphere,
  Vector3,
  type DirectionalLight,
  type Intersection,
  type Object3D,
  type PerspectiveCamera,
  type Raycaster,
  type Scene,
} from "three";
import type { PipelineCompiler } from "../pipeline-compiler";
import { createInstancedMesh } from "../utils/create-instanced-mesh";

import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type NodeMaterial } from "three/webgpu";

import { buildBasaltShell } from "./terrain-basalt";
import { createRiftShell } from "./terrain-rift-shell";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import { findNearestTerrainHex, type TerrainWorldCoordinate } from "./terrain-coordinates";
import { TerrainField } from "./terrain-field";
import { createEtherealBorderMaterial } from "./terrain-ethereal-border-material";
import { createEtherealTerrainMaterial } from "./terrain-ethereal-material";
import type { TerrainFogMask } from "./terrain-fog-mask";
import { TerrainVillageMap } from "./terrain-village-map";
import { TerrainBiomeMap } from "./terrain-biome-map";
import { GroundLights } from "./ground-lights";
import { clearActiveTerrainBiomeMap, setActiveTerrainBiomeMap } from "../structures/structure-ground";
import {
  createTerrainMaterials,
  TERRAIN_GRID_NO_FOCUS,
  type TerrainLook,
  type TerrainMaterials,
} from "./terrain-material";
import { TerrainPageWorkerClient, TerrainPreparationCancelled } from "./terrain-page-worker-client";
import { isTerrainPropFootprintClear } from "./terrain-prop-footprint";
import { TerrainPropPools, type TerrainPropPoolStats } from "./terrain-prop-pools";
import type { TerrainPropLod } from "./terrain-prop-catalog";
import { TerrainPropView } from "./terrain-prop-view";
import { lantern, TerrainFogField, type TerrainFogFieldStats } from "./terrain-fog-field";
import type { LandSweep } from "./terrain-fog-reveal";

export type TerrainQuality = "balanced" | "high";

interface TerrainQualityProfile {
  dustInteractionStrength: number;
  fogMistStrength: number;
  fogMotionStrength: number;
  propLod: TerrainPropLod;
  waterInteractionStrength: number;
  waterMotion: number;
  wildlife: boolean;
  windStrength: number;
}

const TERRAIN_QUALITY_PROFILES: Readonly<Record<TerrainQuality, TerrainQualityProfile>> = {
  balanced: {
    dustInteractionStrength: 0.55,
    fogMistStrength: 0.12,
    fogMotionStrength: 0.45,
    propLod: "far",
    waterInteractionStrength: 0.55,
    waterMotion: 0.55,
    wildlife: false,
    windStrength: 0.35,
  },
  high: {
    dustInteractionStrength: 1,
    fogMistStrength: 0.24,
    fogMotionStrength: 1,
    propLod: "near",
    waterInteractionStrength: 1,
    waterMotion: 1,
    wildlife: true,
    windStrength: 1,
  },
};
import {
  TerrainMovementEffects,
  type TerrainMovementEffectStats,
  type TerrainMovementInteraction,
} from "./terrain-movement-effects";
import type {
  PreparedTerrainPage,
  TerrainBorderBuffers,
  TerrainGeometryBuffers,
  TerrainPageRequest,
  TerrainSurfaceSample,
  TerrainVillage,
} from "./terrain-types";
import { releaseDrawnObject } from "../utils/release-drawn-object";

interface PresentedTerrainPage {
  prepared: PreparedTerrainPage;
  complete: boolean;
  field: TerrainField;
  fingerprint: string;
  group: Group;
  propInstances: PreparedTerrainPage["propInstances"];
  visiblePropInstances?: PreparedTerrainPage["propInstances"];
  shroudInstances: PreparedTerrainPage["shroudInstances"];
}

export interface TerrainPresentationDiagnostics {
  fogTerrainCells: number;
  geometryBytes: number;
  groundCoverInstances: number;
  pages: number;
  propInstances: number;
  propTriangles: number;
  roadSegments: number;
  settlementSites: number;
  shroudInstances: number;
  shroudTriangles: number;
  triangles: number;
  vertices: number;
}

/** Cumulative upload work, except `propPoolPaddingInstances`, which is the padding drawn right now. */
export interface TerrainUploadMetrics {
  fogMaskFullRebuilds: number;
  fogMaskPageWrites: number;
  fogMaskTexelsWritten: number;
  /** Every retained page rewritten at once; only the prop catalog arriving after pages were presented does this. */
  propPoolFullRewrites: number;
  propPoolInstancesUploaded: number;
  propPoolPaddingInstances: number;
  propPoolPageWrites: number;
}

export class ProceduralTerrain {
  readonly object3d = new Group();
  private readonly materials: TerrainMaterials;
  private readonly wildlife: TerrainWildlife;
  private readonly contacts = new GroundContacts(this.object3d, (x, z) => this.sampleSurface(x, z));
  private readonly pages = new Map<string, PresentedTerrainPage>();
  private readonly retiredPageGroups = new Map<string, Group>();
  private readonly presentationGroup = new Group();
  private readonly etherealMaterial = createEtherealTerrainMaterial();
  private deepFloor: MeshStandardNodeMaterial | null = null;
  private readonly deepFloorUniforms: DeepFloorUniforms;
  private basaltGeometry: BufferGeometry | null = null;
  private riftGeometry: BufferGeometry | null = null;
  private readonly etherealBorders = createEtherealBorderMaterial();
  private surfacePresentation: "world" | "ethereal" = "world";
  private readonly biomeMap = new TerrainBiomeMap();
  private readonly villageMap = new TerrainVillageMap();
  readonly groundLights = new GroundLights();
  private propLod: TerrainPropLod = "near";
  private propView: TerrainPropView | null = null;
  private quality: TerrainQuality = "high";
  private propPools: TerrainPropPools | null = null;
  private propPoolsPromise: Promise<TerrainPropPools> | null = null;
  private propPoolFullRewrites = 0;
  private pageWorker: TerrainPageWorkerClient | null = null;
  private readonly everHeldFog: boolean;
  private readonly fogField: TerrainFogField;
  private readonly movementEffects: TerrainMovementEffects;
  private disposed = false;
  private wildlifeSync: number | null = null;
  private isPropTileOccupied: (col: number, row: number) => boolean = () => false;
  private readonly compilePipelines?: PipelineCompiler;
  private readonly targetScene?: Scene;
  private readonly lightPropsFrom: Vector3 | null;
  private readonly pagesHeld: number | undefined;
  private readonly releaseAppearance: () => void;

  constructor({
    streaming = false,
    deepFloor = DEEP_FLOOR,
    blitzEdge,
    compilePipelines,
    scene,
    look,
    lightPropsFrom = null,
    pagesHeld,
  }: {
    streaming?: boolean;
    deepFloor?: DeepFloorUniforms;
    blitzEdge?: BlitzEdgeUniforms;
    compilePipelines?: PipelineCompiler;
    scene?: Scene;
    look?: TerrainLook;
    lightPropsFrom?: Vector3 | null;
    pagesHeld?: number;
  } = {}) {
    this.lightPropsFrom = lightPropsFrom;
    this.pagesHeld = pagesHeld;
    this.deepFloorUniforms = deepFloor;
    this.compilePipelines = compilePipelines;
    this.targetScene = scene;
    this.everHeldFog = (look?.land ?? "land") === "land";
    this.fogField = new TerrainFogField(deepFloor, blitzEdge);
    if (streaming) this.fogField.enableStreaming();
    this.object3d.name = "procedural-terrain";
    this.presentationGroup.name = "procedural-terrain-pages";
    this.movementEffects = new TerrainMovementEffects((worldX, worldZ) => this.sampleSurface(worldX, worldZ).biome);
    this.wildlife = new TerrainWildlife(
      (x, z) => this.sampleSurface(x, z),
      (material) => this.clearWithFog(material),
      compilePipelines,
      scene,
    );
    this.object3d.add(this.wildlife.object3d);
    this.object3d.add(this.presentationGroup);
    this.object3d.add(this.fogField.object3d);
    this.object3d.add(this.movementEffects.object3d);
    this.materials = createTerrainMaterials(this.biomeMap.texture, this.villageMap, this.groundLights, look);
    this.tintWhatStandsOnIt();
    this.fogField.focus.value = this.materials.grid.focus.value;
    this.clearWithFog(this.materials.land);
    this.clearWithFog(this.materials.openSea);
    this.clearWithFog(this.materials.layer);
    this.clearWithFog(this.materials.layerRift);
    this.clearWithFog(this.etherealMaterial);
    this.clearWithFog(this.etherealBorders.material);
    this.setQuality(this.quality);
    this.releaseAppearance = useWorldAppearanceStore.subscribe(() => this.applyAppearance());
  }

  get windStrength() {
    return this.materials.groundMotion.value;
  }

  get biomeTexture() {
    return this.biomeMap.texture;
  }

  tintWhatStandsOnIt(): void {
    setActiveTerrainBiomeMap(this.biomeMap.texture);
  }

  preparePageAsync(request: TerrainPageRequest): Promise<PreparedTerrainPage> {
    this.requireActive();
    this.pageWorker ??= new TerrainPageWorkerClient();
    return this.pageWorker.prepare(request);
  }

  async prepareGround(request: TerrainPageRequest): Promise<void> {
    if (!this.compilePipelines || !this.targetScene) return;
    const page = await this.preparePageAsync(oneHexOfGround(request)).catch((error) => {
      if (error instanceof TerrainPreparationCancelled) return null;
      throw error;
    });
    if (!page || this.disposed) return;
    const { group } = this.createPresentedPage(page);
    try {
      await this.compilePipelines(group, this.targetScene);
    } finally {
      disposePageGroup(group);
    }
  }

  /**
   * Builds the whole-window fog mask off-thread only when these pages move the fog window; page churn inside a
   * stable window is written as sub-rects at commit, so it resolves to null without a worker round trip.
   */
  prepareFogMaskAsync(preparedPages: readonly PreparedTerrainPage[]): Promise<TerrainFogMask | null> {
    this.requireActive();
    const cells = this.fogField.resolveIncomingFogCells(preparedPages.flatMap((page) => page.shroudInstances));
    if (!this.fogField.requiresMaskRebuild(cells)) return Promise.resolve(null);
    this.pageWorker ??= new TerrainPageWorkerClient();
    return this.pageWorker.prepareFogMask(cells);
  }

  async loadProps(): Promise<void> {
    this.requireActive();
    if (!this.propPoolsPromise) this.propPoolsPromise = TerrainPropPools.load(this.lightPropsFrom, this.pagesHeld);
    const pools = await this.propPoolsPromise;
    if (this.disposed) {
      pools.dispose();
      return;
    }
    if (!this.propPools) {
      this.applyPropExplorationReveal(pools);
      if (this.compilePipelines && this.targetScene) {
        await this.compilePipelines(pools.object3d, this.targetScene);
        if (this.disposed) {
          pools.dispose();
          return;
        }
      }
      this.propPools = pools;
      this.object3d.add(pools.object3d);
      this.writeRetainedPagesToPools();
    }
    pools.setLod(this.propLod);
    this.applyAppearance();
  }

  private clearWithFog(material: NodeMaterial): void {
    if (this.everHeldFog) this.fogField.applyRevealToMaterial(material);
  }

  private applyPropExplorationReveal(pools: TerrainPropPools): void {
    const materials = new Set<MeshStandardNodeMaterial>();
    pools.object3d.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshStandardNodeMaterial) materials.add(object.material);
    });
    materials.forEach((material) => this.clearWithFog(material));
  }

  setPropLod(lod: TerrainPropLod): void {
    this.propLod = lod;
    this.propPools?.setLod(lod);
  }

  setSurfacePresentation(presentation: "world" | "ethereal"): void {
    this.requireActive();
    if (presentation === this.surfacePresentation) return;
    this.surfacePresentation = presentation;
    this.fogField.setSurfacePresentation(presentation);
    this.applyAppearance();
  }

  setLayerMist(place: LayerPlace | null): void {
    this.fogField.setLayerMist(place);
  }

  getSurfacePresentation(): "world" | "ethereal" {
    return this.surfacePresentation;
  }

  setQuality(quality: TerrainQuality): void {
    const profile = TERRAIN_QUALITY_PROFILES[quality];
    this.quality = quality;
    this.setPropLod(profile.propLod);
    this.applyAppearance();
    this.movementEffects.setQuality(profile.waterInteractionStrength, profile.dustInteractionStrength);
  }

  private applyAppearance(): void {
    const { fogStyle, reducedMotion } = useWorldAppearanceStore.getState();
    const profile = TERRAIN_QUALITY_PROFILES[this.quality];
    const motion = reducedMotion ? 0 : 1;
    this.etherealBorders.motion.value = motion;
    this.fogField.setStyle(fogStyle);
    this.fogField.setReducedMotion(reducedMotion);
    this.fogField.setQuality(profile.fogMotionStrength * motion, profile.fogMistStrength);
    this.propPools?.setWindStrength(profile.windStrength * motion);
    this.materials.waterMotion.value = profile.waterMotion * motion;
    this.materials.groundMotion.value = profile.windStrength * motion;
    this.groundLights.setFlickering(!reducedMotion);
    const worldSurface = this.surfacePresentation === "world";
    if (this.propPools) this.propPools.object3d.visible = worldSurface;
    this.movementEffects.object3d.visible = worldSurface;
    this.wildlife.object3d.visible = worldSurface && profile.wildlife && !reducedMotion;
  }

  getQuality(): TerrainQuality {
    return this.quality;
  }

  getPropStats(): TerrainPropPoolStats {
    return this.propPools?.getStats() ?? { groundCoverInstances: 0, instances: 0, triangles: 0 };
  }

  arePropsLoaded(): boolean {
    return this.propPools !== null;
  }

  getShroudStats(): TerrainFogFieldStats {
    return this.fogField.getStats();
  }

  getUploadMetrics(): TerrainUploadMetrics {
    const props = this.propPools?.getMetrics() ?? { instancesUploaded: 0, pageWrites: 0, paddingInstances: 0 };
    const fog = this.fogField.getMetrics();
    return {
      fogMaskFullRebuilds: fog.fullRebuilds,
      fogMaskPageWrites: fog.pageWrites,
      fogMaskTexelsWritten: fog.texelsWritten,
      propPoolFullRewrites: this.propPoolFullRewrites,
      propPoolInstancesUploaded: props.instancesUploaded,
      propPoolPaddingInstances: props.paddingInstances,
      propPoolPageWrites: props.pageWrites,
    };
  }

  setGridAtRest(strength: number): void {
    this.materials.grid.rest.value = strength;
  }

  setGridFocus(cursor: TerrainWorldCoordinate | null, army: TerrainWorldCoordinate | null): void {
    if (army && (army.x !== lantern.value.x || army.z !== lantern.value.y))
      lantern.value.set(army.x, army.z, mistAnimationTime.value);
    const far = TERRAIN_GRID_NO_FOCUS;
    this.materials.grid.focus.value.set(cursor?.x ?? far, cursor?.z ?? far, army?.x ?? far, army?.z ?? far);
  }

  setMovementInteractions(interactions: readonly TerrainMovementInteraction[]): void {
    this.requireActive();
    this.movementEffects.sync(interactions);
    this.wildlife.setArmies(interactions);
  }

  getMovementInteractionStats(): TerrainMovementEffectStats {
    return this.movementEffects.getStats();
  }

  cancelShroudReveals(): void {
    this.fogField.cancelReveals();
  }

  sweepLand(sweep: LandSweep): void {
    this.fogField.sweepLand(sweep);
  }

  setLandLifted(lifted: boolean): void {
    this.fogField.setLandLifted(lifted);
  }

  queueShroudReveal(col: number, row: number, source?: { col: number; row: number }): void {
    this.fogField.queueReveal(col, row, source);
  }

  /** Calls `shown` once an explored cell reads as explored: half its fog cleared, or at once with none to clear. */
  whenShroudRevealed(col: number, row: number, shown: () => void): void {
    this.fogField.whenRevealed(col, row, shown);
  }

  update(
    deltaSeconds: number,
    animalsSeenFrom = this.propView,
    sun?: DirectionalLight,
    sites?: (contacts: GroundContacts) => void,
  ): void {
    this.fogField.updateAnimation(deltaSeconds);
    this.movementEffects.update(deltaSeconds);
    this.contacts.begin(animalsSeenFrom, sun);
    this.wildlife.update(deltaSeconds, animalsSeenFrom, this.contacts);
    sites?.(this.contacts);
    this.contacts.finish();
  }

  keepAnimalsAway(): void {
    this.wildlife.keepAway();
  }

  letAnimalsIn(): void {
    this.wildlife.letIn();
  }

  loadWildlife(): Promise<void> {
    return this.wildlife.load();
  }

  getWildlifeStats() {
    return this.wildlife.getStats();
  }

  /** Presents exactly these pages as one coherent geometry, props, sampling, and fog change. */
  present(
    preparedPages: readonly PreparedTerrainPage[],
    preparedFogMask: TerrainFogMask | null = null,
  ): TerrainPresentationDiagnostics {
    const nextPageKeys = new Set(preparedPages.map((page) => page.request.pageKey));
    const releasedPageKeys = Array.from(this.pages.keys()).filter((pageKey) => !nextPageKeys.has(pageKey));
    this.commitPages(preparedPages, releasedPageKeys, preparedFogMask);
    return this.summarize(preparedPages);
  }

  /**
   * Commits a ready group without exposing a render boundary between geometry, prop storage, sampling, and fog.
   * Pages become reusable only after every write and the fog upload complete, so a failed or superseded caller can
   * retry the same fingerprint.
   */
  commitPages(
    preparedPages: readonly PreparedTerrainPage[],
    releasedPageKeys: readonly string[] = [],
    preparedFogMask: TerrainFogMask | null = null,
  ): void {
    this.requireActive();
    requireUniquePageKeys(preparedPages);
    requireDisjointPageKeys(preparedPages, releasedPageKeys);
    const changedPages = preparedPages.filter((page) => !this.isPagePresented(page));
    const nextPages = this.stagePresentedPages(changedPages);
    const affectedPageKeys = new Set([...releasedPageKeys, ...changedPages.map(({ request }) => request.pageKey)]);
    const previousPages = new Map(
      Array.from(affectedPageKeys, (pageKey) => [pageKey, this.pages.get(pageKey)] as const),
    );

    try {
      releasedPageKeys.forEach((pageKey) => this.releasePageWrites(pageKey));
      for (const { page, presented } of nextPages) this.writePageState(page, presented);
      this.fogField.commit(preparedFogMask);
    } catch (error) {
      try {
        this.restorePageWrites(previousPages);
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], "Terrain page commit and rollback both failed");
      } finally {
        nextPages.forEach(({ presented }) => disposePageGeometry(presented));
      }
      throw error;
    }

    releasedPageKeys.forEach((pageKey) => this.releasePageGeometry(pageKey));
    for (const { page, presented } of nextPages) this.installPageGeometry(page, presented);
    nextPages.forEach(({ presented }) => {
      presented.complete = true;
    });
    if (affectedPageKeys.size > 0) this.syncWildlife();
  }

  /** Whether this fingerprint has completed geometry, prop storage, sampling, and fog installation. */
  isPagePresented(preparedPage: PreparedTerrainPage): boolean {
    const page = this.pages.get(preparedPage.request.pageKey);
    return page?.complete === true && page.fingerprint === preparedPage.fingerprint;
  }

  summarize(preparedPages: readonly PreparedTerrainPage[]): TerrainPresentationDiagnostics {
    this.requireActive();
    const summary = summarizePresentation(preparedPages, this.getPropStats(), this.getShroudStats());
    for (const geometry of [this.basaltGeometry, this.riftGeometry])
      if (geometry) summary.geometryBytes += countBufferGeometryBytes(geometry);
    for (const prepared of preparedPages) {
      const group = this.pages.get(prepared.request.pageKey)?.group;
      if (!group || !(prepared.basaltInstances ?? prepared.riftInstances)) continue;
      group.traverse((object) => {
        if (!(object instanceof InstancedMesh) || !object.userData.basaltInstances) return;
        summary.geometryBytes += object.instanceMatrix.array.byteLength;
      });
    }
    return summary;
  }

  /** Committed meshes, for the in-game proof: actual material and instance count, not requested depth. */
  getEtherealPresentation() {
    return [...this.pages.values()].flatMap((page) =>
      page.group.children.flatMap((object) => {
        if (!(object instanceof InstancedMesh) || !object.userData.basaltInstances) return [];
        return [
          {
            page: page.prepared.request.pageKey,
            depth: object.userData.surfaceDepth as number,
            material: Array.isArray(object.material)
              ? object.material.map((material) => material.name).join(",")
              : object.material.name,
            layerGround: [object.material].flat().every((material) => material.userData.layerGround === true),
            instances: object.count,
          },
        ];
      }),
    );
  }

  refreshPropOccupancy(isOccupied: (col: number, row: number) => boolean): void {
    this.isPropTileOccupied = isOccupied;
    this.pages.forEach(({ prepared }) => this.writePollenMask(prepared));
    this.pages.forEach((page, key) => this.writeVisibleProps(key, page));
    this.syncWildlifeInNextPicture();
  }

  drawPropsSeenFrom(camera: PerspectiveCamera, sun: DirectionalLight): TerrainPropView | null {
    this.propView ??= new TerrainPropView();
    if (!this.propView.lookFrom(camera, sun)) return null;
    this.pages.forEach((page, key) => this.writeVisibleProps(key, page));
    return this.propView;
  }

  private syncWildlifeInNextPicture(): void {
    if (this.wildlifeSync !== null) return;
    this.wildlifeSync = requestAnimationFrame(() => {
      this.wildlifeSync = null;
      this.syncWildlife();
    });
  }

  private syncWildlife(): void {
    const pages = [...this.pages.values()];
    const cells = pages.flatMap((page) =>
      page.prepared.request.cells
        .filter((cell) => typeof cell.surfacePresentation !== "number" && cell.surfacePresentation !== "deep")
        .map((cell) => ({
          ...cell,
          occupied: cell.occupied || this.isPropTileOccupied(cell.col, cell.row),
        })),
    );
    this.wildlife.sync(
      cells,
      pages.flatMap((page) => page.propInstances),
    );
  }

  private writeVisibleProps(pageKey: string, page: PresentedTerrainPage): void {
    if (!this.propPools) return;
    const occupancy = new Map<string, boolean>();
    const isOccupied = (col: number, row: number) => {
      const key = `${col}:${row}`;
      if (!occupancy.has(key)) occupancy.set(key, this.isPropTileOccupied(col, row));
      return occupancy.get(key)!;
    };
    const { propPools, propView } = this;
    const visible = page.propInstances.filter(
      (instance) =>
        (!propView || propPools.isInView(instance, propView)) &&
        isTerrainPropFootprintClear(instance, { isBlocked: isOccupied, isOccupied }),
    );
    if (
      page.visiblePropInstances?.length === visible.length &&
      visible.every((instance, index) => instance === page.visiblePropInstances?.[index])
    )
      return;
    this.propPools.writePage(pageKey, visible, this.everHeldFog ? ringExposure : undefined);
    page.visiblePropInstances = visible;
  }

  sampleSurface(worldX: number, worldZ: number): TerrainSurfaceSample {
    this.requireActive();
    const owner = findNearestTerrainHex(worldX, worldZ);
    for (const page of this.pages.values()) {
      if (page.field.ownsCell(owner.col, owner.row)) return page.field.sampleSurface(worldX, worldZ);
    }
    return { biome: null, height: 0, normal: [0, 1, 0] };
  }

  sampleHeight(worldX: number, worldZ: number): number {
    this.requireActive();
    const owner = findNearestTerrainHex(worldX, worldZ);
    for (const page of this.pages.values()) {
      if (page.field.ownsCell(owner.col, owner.row)) return page.field.sampleHeight(worldX, worldZ);
    }
    return 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.wildlifeSync !== null) cancelAnimationFrame(this.wildlifeSync);
    this.releaseAppearance();
    this.flushAllRetiredPageGroups();
    this.pages.forEach(disposePageGeometry);
    this.pages.clear();
    this.deepFloor?.dispose();
    this.deepFloor = null;
    this.basaltGeometry?.dispose();
    this.basaltGeometry = null;
    this.riftGeometry?.dispose();
    this.riftGeometry = null;
    this.presentationGroup.clear();
    this.object3d.clear();
    this.pageWorker?.dispose();
    this.pageWorker = null;
    this.propPools?.dispose();
    this.propPools = null;
    this.fogField.dispose();
    this.movementEffects.dispose();
    this.contacts.dispose();
    this.wildlife.dispose();
    new Set([
      this.materials.land,
      this.materials.openSea,
      this.materials.layer,
      this.materials.layerRift,
      this.etherealMaterial,
      this.etherealBorders.material,
    ]).forEach((material) => material.dispose());
    clearActiveTerrainBiomeMap(this.biomeMap.texture);
    this.biomeMap.dispose();
    this.villageMap.dispose();
    this.groundLights.dispose();
  }

  private stagePresentedPages(
    preparedPages: readonly PreparedTerrainPage[],
  ): Array<{ page: PreparedTerrainPage; presented: PresentedTerrainPage }> {
    const staged: Array<{ page: PreparedTerrainPage; presented: PresentedTerrainPage }> = [];
    try {
      preparedPages.forEach((page) => staged.push({ page, presented: this.createPresentedPage(page) }));
      return staged;
    } catch (error) {
      staged.forEach(({ presented }) => disposePageGeometry(presented));
      throw error;
    }
  }

  private writePollenMask({ request, origin }: PreparedTerrainPage) {
    if (request.cells.some((cell) => cell.surfacePresentation === 1))
      this.biomeMap.writeOccupancy(request.cells, origin, this.isPropTileOccupied);
  }

  private writePageState(preparedPage: PreparedTerrainPage, presented: PresentedTerrainPage): void {
    const pageKey = preparedPage.request.pageKey;
    this.writeVisibleProps(pageKey, presented);
    this.fogField.setPage(pageKey, preparedPage.shroudInstances);
    const { cells, halo } = preparedPage.request;
    const allCells = [...cells, ...halo];
    this.biomeMap.write(allCells, preparedPage.origin);
    this.writePollenMask(preparedPage);
    this.biomeMap.writeLayers(preparedPage.layerPaint, preparedPage.origin);
    this.villageMap.write(undefined);
  }

  public writeVillage(village: TerrainVillage, animate: boolean): void {
    this.villageMap.write(village, animate);
  }

  private installPageGeometry(preparedPage: PreparedTerrainPage, presented: PresentedTerrainPage): void {
    const pageKey = preparedPage.request.pageKey;
    const retained = this.pages.get(pageKey);
    if (retained) {
      this.presentationGroup.remove(retained.group);
      this.retirePageAfterNextRender(pageKey, retained.group, presented.group);
    }
    this.pages.set(pageKey, presented);
    this.presentationGroup.add(presented.group);
  }

  private retirePageAfterNextRender(pageKey: string, retiredGroup: Group, replacementGroup: Group): void {
    this.flushRetiredPageGroup(pageKey);
    disposePageBuffers(retiredGroup);
    const anchor = findPageRenderAnchor(replacementGroup);
    if (!anchor) {
      releaseRetiredPageGroup(retiredGroup);
      return;
    }
    this.retiredPageGroups.set(pageKey, retiredGroup);
    const previousAfterRender = anchor.onAfterRender;
    anchor.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
      previousAfterRender.call(anchor, renderer, scene, camera, geometry, material, group);
      if (scene.overrideMaterial !== null) return;
      anchor.onAfterRender = previousAfterRender;
      if (this.retiredPageGroups.get(pageKey) === retiredGroup) {
        this.flushRetiredPageGroup(pageKey);
      }
    };
  }

  private flushRetiredPageGroup(pageKey: string): void {
    const retired = this.retiredPageGroups.get(pageKey);
    if (!retired) return;
    this.retiredPageGroups.delete(pageKey);
    releaseRetiredPageGroup(retired);
  }

  private flushAllRetiredPageGroups(): void {
    this.retiredPageGroups.forEach((group) => releaseRetiredPageGroup(group));
    this.retiredPageGroups.clear();
  }

  private releasePageWrites(pageKey: string): void {
    this.propPools?.releasePage(pageKey);
    this.fogField.removePage(pageKey);
  }

  private releasePageGeometry(pageKey: string): void {
    this.flushRetiredPageGroup(pageKey);
    const page = this.pages.get(pageKey);
    if (!page) return;
    this.presentationGroup.remove(page.group);
    disposePageGeometry(page);
    this.pages.delete(pageKey);
  }

  private restorePageWrites(previousPages: ReadonlyMap<string, PresentedTerrainPage | undefined>): void {
    previousPages.forEach((page, pageKey) => {
      if (page) {
        // A failed replacement may have overwritten the pool even when visibility is unchanged.
        page.visiblePropInstances = undefined;
        this.writeVisibleProps(pageKey, page);
        this.fogField.setPage(pageKey, page.shroudInstances);
      } else {
        this.propPools?.releasePage(pageKey);
        this.fogField.removePage(pageKey);
      }
    });
    this.fogField.commit();
  }

  private surfaceMaterial(code: SurfaceCode): MeshStandardNodeMaterial {
    if (code === 0) return this.etherealMaterial;
    if (layerOfSurface(code)) return this.materials.layer;
    if (!this.deepFloor) {
      this.deepFloor = createDeepFloorMaterial(this.deepFloorUniforms, this.biomeMap.texture);
      this.clearWithFog(this.deepFloor);
    }
    return this.deepFloor;
  }

  private createPresentedPage(preparedPage: PreparedTerrainPage): PresentedTerrainPage {
    const group = new Group();
    group.name = `terrain-page:${preparedPage.request.pageKey}`;
    const addGround = (ground: Mesh) => {
      ground.renderOrder = DRAWN_AFTER_EVERY_MODEL;
      group.add(ground);
    };
    try {
      if (preparedPage.buffers.indices.length) addGround(createTerrainMesh(preparedPage.buffers, this.materials));
      if (preparedPage.basaltInstances) {
        this.basaltGeometry ??= createBasaltGeometry();
        for (const [depth, tiles] of groupBasaltByDepth(preparedPage.basaltInstances)) {
          const mesh = createBasaltPageMesh(new Float32Array(tiles), this.surfaceMaterial(depth), this.basaltGeometry);
          mesh.userData.surfaceDepth = depth;
          addGround(mesh);
        }
      }
      if (preparedPage.riftInstances) {
        this.riftGeometry ??= createLayerRiftGeometry();
        for (const [depth, tiles] of groupBasaltByDepth(preparedPage.riftInstances)) {
          const mesh = createBasaltPageMesh(new Float32Array(tiles), this.materials.layerRift, this.riftGeometry);
          mesh.userData.surfaceDepth = depth;
          addGround(mesh);
        }
      }
      if (preparedPage.borderBuffers) {
        group.add(createBorderMesh(preparedPage.borderBuffers, this.etherealBorders.material));
      }
    } catch (error) {
      disposePageGroup(group);
      throw error;
    }
    const field = new TerrainField(preparedPage.request);
    return {
      complete: false,
      field,
      fingerprint: preparedPage.fingerprint,
      prepared: preparedPage,
      group,
      propInstances: preparedPage.propInstances,
      shroudInstances: preparedPage.shroudInstances,
    };
  }

  private writeRetainedPagesToPools(): void {
    if (this.pages.size === 0) return;
    this.pages.forEach((page, pageKey) => {
      page.visiblePropInstances = undefined;
      this.writeVisibleProps(pageKey, page);
    });
    this.propPoolFullRewrites += 1;
  }

  private requireActive(): void {
    if (this.disposed) throw new Error("ProceduralTerrain has been disposed");
  }
}

const oneHexOfGround = (request: TerrainPageRequest): TerrainPageRequest => ({
  ...request,
  cells: request.cells.slice(0, 1),
  halo: [],
  plain: true,
  roadSegments: [],
  settlementAnchors: [],
});

const DRAWN_AFTER_EVERY_MODEL = 1_000;

type SurfaceCode = 0 | EtherealLayer | typeof DEEP_SURFACE_CODE;

/** Pages may cross a Frontier band; grouping by the carried depth never tints a neighbouring depth. */
function groupBasaltByDepth(instances: Float32Array): Map<SurfaceCode, number[]> {
  const groups = new Map<SurfaceCode, number[]>();
  for (let index = 0; index < instances.length; index += 3) {
    const depth = instances[index + 2];
    if (depth !== 0 && depth !== 1 && depth !== 2 && depth !== 3 && depth !== DEEP_SURFACE_CODE)
      throw new Error(`Invalid terrain depth: ${depth}`);
    const tiles = groups.get(depth) ?? [];
    tiles.push(instances[index], instances[index + 1]);
    groups.set(depth, tiles);
  }
  return groups;
}

function createBasaltPageMesh(
  tiles: Float32Array,
  material: MeshStandardNodeMaterial,
  geometry: BufferGeometry,
): InstancedMesh {
  const mesh = createInstancedMesh(geometry, material, tiles.length / 2);
  mesh.name = "procedural-terrain-basalt";
  mesh.boundingSphere = basaltPageBounds(tiles);
  mesh.receiveShadow = true;
  mesh.userData.basaltInstances = true;
  mesh.raycast = disableTerrainRaycast;
  const matrix = new Matrix4();
  for (let index = 0; index < tiles.length; index += 2)
    mesh.setMatrixAt(index / 2, matrix.makeTranslation(tiles[index], 0, tiles[index + 1]));
  mesh.instanceMatrix.needsUpdate = true;
  // Keep createInstancedMesh's first-draw backend setup hook intact.
  return mesh;
}

function createLayerRiftGeometry(): BufferGeometry {
  const geometry = createRiftShell().translate(0, TERRAIN_GROUND_HEIGHT, 0);
  geometry.userData.sharedTerrain = true;
  return geometry;
}

function createBasaltGeometry(): BufferGeometry {
  const source = buildBasaltShell();
  const geometry = new BufferGeometry();
  geometry.setIndex(new BufferAttribute(new Uint16Array(source.indices), 1));
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(source.positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(source.normals), 3));
  geometry.setAttribute("terrainColor", new BufferAttribute(new Float32Array(source.colors), 3));
  geometry.userData.sharedTerrain = true;
  return geometry;
}

function basaltPageBounds(tiles: Float32Array): Sphere {
  const box = new Box3();
  for (let index = 0; index < tiles.length; index += 2) {
    box.expandByPoint(new Vector3(tiles[index] - 1, 0, tiles[index + 1] - 1));
    box.expandByPoint(new Vector3(tiles[index] + 1, TERRAIN_GROUND_HEIGHT, tiles[index + 1] + 1));
  }
  return box.getBoundingSphere(new Sphere());
}

function countBufferGeometryBytes(geometry: BufferGeometry): number {
  return (
    Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength, 0) +
    (geometry.index?.array.byteLength ?? 0)
  );
}

function createBorderMesh(buffers: TerrainBorderBuffers, material: MeshBasicNodeMaterial): Mesh {
  const geometry = new BufferGeometry();
  geometry.name = "procedural-terrain-borders";
  geometry.setIndex(new BufferAttribute(buffers.indices, 1));
  geometry.setAttribute("position", new BufferAttribute(buffers.positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(buffers.normals, 3));
  geometry.setAttribute("uv", new BufferAttribute(buffers.uvs, 2));
  geometry.setAttribute("terrainColor", new BufferAttribute(buffers.colors, 3));
  geometry.boundingBox = new Box3(new Vector3(...buffers.bounds.boxMin), new Vector3(...buffers.bounds.boxMax));
  geometry.boundingSphere = new Sphere(new Vector3(...buffers.bounds.sphereCenter), buffers.bounds.sphereRadius);

  const mesh = new Mesh(geometry, material);
  mesh.name = "procedural-terrain-borders";
  mesh.renderOrder = 2;
  mesh.raycast = disableTerrainRaycast;
  return mesh;
}

function createTerrainMesh(
  buffers: TerrainGeometryBuffers,
  { land, openSea }: Pick<TerrainMaterials, "land" | "openSea">,
): Mesh {
  const geometry = new BufferGeometry();
  try {
    geometry.name = "procedural-terrain-land";
    const { indices, openSeaFrom } = buffers;
    geometry.setIndex(new BufferAttribute(indices, 1));
    if (openSeaFrom > 0) geometry.addGroup(0, openSeaFrom, 0);
    if (openSeaFrom < indices.length) geometry.addGroup(openSeaFrom, indices.length - openSeaFrom, 1);
    geometry.setAttribute("position", new BufferAttribute(buffers.positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(buffers.normals, 3));
    geometry.setAttribute(
      "terrainBasaltWeight",
      new BufferAttribute(buffers.basaltWeights ?? new Float32Array(buffers.positions.length / 3), 1),
    );
    geometry.setAttribute(
      "terrainRift",
      new BufferAttribute(buffers.rift ?? new Float32Array((buffers.positions.length / 3) * 3), 3),
    );
    geometry.setAttribute("terrainRoughness", new BufferAttribute(buffers.roughness, 1));
    geometry.setAttribute("terrainClimate", new BufferAttribute(buffers.climate, 3));
    geometry.setAttribute("terrainTint", new BufferAttribute(buffers.tints, 3));
    geometry.boundingBox = new Box3(new Vector3(...buffers.bounds.boxMin), new Vector3(...buffers.bounds.boxMax));
    geometry.boundingSphere = new Sphere(new Vector3(...buffers.bounds.sphereCenter), buffers.bounds.sphereRadius);
  } catch (error) {
    geometry.dispose();
    throw error;
  }

  const mesh = new Mesh(geometry, [land, openSea]);
  mesh.name = "procedural-terrain-land";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.raycast = disableTerrainRaycast;
  return mesh;
}

function disableTerrainRaycast(raycaster: Raycaster, intersects: Intersection<Object3D>[]): void {
  void raycaster;
  void intersects;
}

function findPageRenderAnchor(group: Group): Mesh | null {
  let fallback: Mesh | null = null;
  for (const child of group.children) {
    if (!(child instanceof Mesh)) continue;
    if (child.name === "procedural-terrain-land") return child;
    fallback ??= child;
  }
  return fallback;
}

function disposePageGeometry(page: PresentedTerrainPage): void {
  disposePageGroup(page.group);
}

function disposePageBuffers(group: Group): void {
  group.traverse((object) => {
    if (object instanceof Mesh && !object.geometry.userData.sharedTerrain) object.geometry.dispose();
  });
}

function releaseRetiredPageGroup(group: Group): void {
  group.traverse((object) => {
    if (object instanceof InstancedMesh) object.dispose();
  });
  releaseDrawnObject(group);
  group.clear();
}

function disposePageGroup(group: Group): void {
  disposePageBuffers(group);
  releaseRetiredPageGroup(group);
}

function requireUniquePageKeys(pages: readonly PreparedTerrainPage[]): void {
  const keys = new Set<string>();
  for (const page of pages) {
    if (keys.has(page.request.pageKey)) {
      throw new Error(`Terrain presentation received duplicate page: ${page.request.pageKey}`);
    }
    keys.add(page.request.pageKey);
  }
}

function requireDisjointPageKeys(pages: readonly PreparedTerrainPage[], releasedPageKeys: readonly string[]): void {
  const changedPageKeys = new Set(pages.map(({ request }) => request.pageKey));
  const overlap = releasedPageKeys.find((pageKey) => changedPageKeys.has(pageKey));
  if (overlap) throw new Error(`Terrain page cannot be committed and released together: ${overlap}`);
}

function summarizePresentation(
  pages: readonly PreparedTerrainPage[],
  propStats: TerrainPropPoolStats,
  shroudStats: TerrainFogFieldStats,
): TerrainPresentationDiagnostics {
  const roadSegments = new Set(
    pages.flatMap(({ request }) => request.roadSegments.map(({ start, end }) => `${start.join(",")}:${end.join(",")}`)),
  ).size;
  const settlementSites = new Set(
    pages.flatMap(({ request }) => request.settlementAnchors.map(({ structureId }) => structureId)),
  ).size;
  const terrain = pages.reduce<
    Omit<
      TerrainPresentationDiagnostics,
      | "groundCoverInstances"
      | "propInstances"
      | "propTriangles"
      | "roadSegments"
      | "settlementSites"
      | "shroudInstances"
      | "shroudTriangles"
    >
  >(
    (summary, page) => ({
      fogTerrainCells: summary.fogTerrainCells + page.diagnostics.fogTerrainCells,
      geometryBytes: summary.geometryBytes + page.diagnostics.geometryBytes,
      pages: summary.pages + 1,
      triangles: summary.triangles + page.diagnostics.triangles,
      vertices: summary.vertices + page.diagnostics.vertices,
    }),
    {
      fogTerrainCells: 0,
      geometryBytes: 0,
      pages: 0,
      triangles: 0,
      vertices: 0,
    },
  );
  return {
    ...terrain,
    groundCoverInstances: propStats.groundCoverInstances,
    propInstances: propStats.instances,
    propTriangles: propStats.triangles,
    roadSegments,
    settlementSites,
    shroudInstances: shroudStats.instances,
    shroudTriangles: shroudStats.triangles,
  };
}
