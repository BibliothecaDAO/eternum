import type { GroundLights } from "../terrain/ground-lights";
import { SPIRE_GROUND_LIGHT } from "../structures/structure-ground-lights";
import { isWithinWorldOriginReach, subscribeWorldOrigin, worldOrigin } from "../world-origin";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { activeMapLayer } from "@/three/map-layer";
import { FELT_CENTER } from "@/ui/config";
import { SPIRE_WORDS } from "@/ui/design-system/kit/words";
import { projectionChangesForLayer, type WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";
import { TileOccupier } from "@bibliothecadao/types";
import { Camera, Group, Matrix4, Object3D, Scene, type Vector3 } from "three";
import { planGameEnd, type EndgameHex, type EndgamePlan } from "../effects/endgame/plan";
import { MapEndPresentation } from "../effects/endgame/presentation";
import type { EndgameSpireSource } from "../effects/endgame/spire-event";
import type { PipelineCompiler } from "../pipeline-compiler";
import type { endgameFrame } from "../effects/endgame/sequence";
import type { MapPlateScope } from "../map-plates/map-plate-layer";
import type { MapPlate } from "../map-plates/map-plate-model";
import { spireLayerForDepth, type SpireLayerVariant } from "../structures/spire-layer";
import type { SpireModel } from "../structures/spire-model";
import { FLAT_TERRAIN_SURFACE, placePositionOnTerrain, type TerrainSurface } from "../terrain/terrain-surface";
import { getWorldPositionForHex } from "../utils";
import { afterWorldInteractive } from "@/game-entry/world-interactive";

type SpireHex = { col: number; row: number; dormant: boolean; entityId: number; layer: SpireLayerVariant };

type PlacedSpire = { hex: SpireHex; position: Vector3; labelHeight: number };

type SpireRuntime = readonly [typeof import("../structures/spire-kit"), typeof import("../structures/spire-model")];
let spireRuntimePromise: Promise<SpireRuntime> | null = null;

function loadSpireRuntime(): Promise<SpireRuntime> {
  return (spireRuntimePromise ??= Promise.all([
    import("../structures/spire-kit"),
    import("../structures/spire-model"),
  ]).catch((error) => {
    spireRuntimePromise = null;
    throw error;
  }));
}

const isSpireTile = (occupierType: number | undefined) =>
  occupierType === TileOccupier.Spire || occupierType === TileOccupier.DormantSpire;

class EndgameSpireRig implements EndgameSpireSource {
  readonly group = new Group();
  readonly orbGeometry: SpireModel["orbGeometry"];
  private readonly models: SpireModel[];
  private readonly slots: Array<{ layer: SpireLayerVariant; model: SpireModel; slot: number }>;

  constructor(
    layers: readonly SpireLayerVariant[],
    createModel: (layer: SpireLayerVariant, capacity: number) => SpireModel,
  ) {
    this.group.name = "Endgame sources";
    const byLayer = new Map<SpireLayerVariant, SpireModel>();
    const counts = new Map<SpireLayerVariant, number>();
    for (const layer of layers) counts.set(layer, (counts.get(layer) ?? 0) + 1);
    for (const [layer, capacity] of counts) {
      const model = createModel(layer, capacity);
      model.group.name = `Endgame sources (${layer})`;
      byLayer.set(layer, model);
      this.group.add(model.group);
    }
    const nextSlot = new Map<SpireLayerVariant, number>();
    this.slots = layers.map((layer) => {
      const slot = nextSlot.get(layer) ?? 0;
      nextSlot.set(layer, slot + 1);
      return { layer, model: byLayer.get(layer)!, slot };
    });
    this.models = [...byLayer.values()];
    this.orbGeometry = this.models[0].orbGeometry;
  }

  supportsLayers(layers: readonly SpireLayerVariant[]): boolean {
    return layers.length <= this.slots.length && layers.every((layer, index) => this.slots[index].layer === layer);
  }

  placeSpire(index: number, matrix: Matrix4, dormant: boolean): void {
    const entry = this.slots[index];
    if (entry) entry.model.placeSpire(entry.slot, matrix, dormant);
  }

  setCount(count: number): void {
    const active = new Map<SpireModel, number>();
    for (let i = 0; i < Math.min(count, this.slots.length); i++) {
      const model = this.slots[i].model;
      active.set(model, (active.get(model) ?? 0) + 1);
    }
    for (const model of this.models) model.setCount(active.get(model) ?? 0);
  }

  setOrbScale(index: number, scale: number): void {
    const entry = this.slots[index];
    if (entry) entry.model.setOrbScale(entry.slot, scale);
  }

  getOrbTransform(index: number, target: Matrix4): boolean {
    const entry = this.slots[index];
    return entry ? entry.model.getOrbTransform(entry.slot, target) : false;
  }

  needsUpdate(): void {
    for (const model of this.models) model.needsUpdate();
  }

  updateAnimations(delta: number, context?: { camera?: Camera }): void {
    for (const model of this.models) model.updateAnimations(delta, context);
  }

  dispose(): void {
    for (const model of this.models) model.dispose();
    this.group.removeFromParent();
  }
}

export class SpireManager {
  private readonly dummy = new Object3D();
  private readonly subscriptions: Array<() => void>;
  private placements: PlacedSpire[] = [];
  private readonly models = new Map<SpireLayerVariant, SpireModel>();
  private readonly capacities = new Map<SpireLayerVariant, number>();
  private readonly loadingLayers = new Map<SpireLayerVariant, Promise<void>>();
  private modelVisible = true;
  private destroyed = false;
  private endgamePlan: EndgamePlan | null = null;
  private endgameEffect: MapEndPresentation | null = null;
  private endgameModel: EndgameSpireRig | null = null;
  private endgameLoading: Promise<void> | null = null;
  private endgameFailed = false;
  private endgameOrigin = "";
  private gameEndRequested = false;

  constructor(
    private readonly scene: Scene,
    private readonly projection: WorldSpatialProjection,
    private readonly plates: MapPlateScope = NO_MAP_PLATES,
    private readonly terrain: TerrainSurface = FLAT_TERRAIN_SURFACE,
    private readonly compilePipelines: PipelineCompiler = async () => {},
    private readonly groundLights: GroundLights | null = null,
    private readonly depthForHex: (hex: { col: number; row: number }) => number = () => 0,
  ) {
    this.subscriptions = [
      projection.subscribeTiles((changes) => {
        const relevant = projectionChangesForLayer(changes, activeMapLayer());
        if (
          relevant.some(
            ({ previous, current }) => isSpireTile(previous?.occupierType) || isSpireTile(current?.occupierType),
          )
        )
          this.refresh();
      }),
      useUIStore.subscribe(
        (state) => state.mapLayer,
        () => {
          this.clearEndgame();
          this.refresh();
        },
      ),
      subscribeWorldOrigin(() => this.refresh()),
    ];
    this.refresh();
  }

  public advanceGameEnd(
    frame: ReturnType<typeof endgameFrame>,
    delta: number,
    camera: Camera,
    sparedHex: EndgameHex | null,
  ): void {
    if (frame.phase === "live") {
      if (this.endgamePlan) {
        this.clearEndgame();
        this.refresh();
      }
      return;
    }
    this.prepareGameEnd();
    const origin = worldOrigin(),
      originKey = origin.col + ":" + origin.row;
    if (this.endgamePlan && this.endgameOrigin !== originKey) {
      this.clearEndgame();
      this.refresh();
    }
    if (!this.endgamePlan) {
      this.endgameOrigin = originKey;
      const offset = FELT_CENTER();
      const tiles = this.projection
        .getTiles(activeMapLayer())
        .filter((tile) =>
          isWithinWorldOriginReach({ col: tile.hexCoords.col - offset, row: tile.hexCoords.row - offset }),
        )
        .map((tile) => ({
          col: tile.hexCoords.col - offset,
          row: tile.hexCoords.row - offset,
          occupied: tile.occupierType !== TileOccupier.None,
        }));
      const spires = this.nativeSpireHexes()
        .filter((hex) => isWithinWorldOriginReach({ col: hex.col - offset, row: hex.row - offset }))
        .map((hex) => ({ col: hex.col - offset, row: hex.row - offset }));
      this.endgamePlan = planGameEnd(tiles, spires, sparedHex);
      if (!this.endgamePlan) return;
      this.refresh();
    }
    this.endgamePlan.sparedHex = sparedHex;
    const targetLayers = this.resolveEndgameLayers(this.endgamePlan);
    if (!this.endgameModel || !this.endgameModel.supportsLayers(targetLayers)) {
      if (!this.endgameLoading && !this.endgameFailed) this.startEndgameLoad(targetLayers);
      return;
    }
    if (!this.endgameEffect) return;
    this.endgameEffect.setPlan(this.endgamePlan);
    this.endgamePlan.sources.forEach((hex, index) => {
      const position = getWorldPositionForHex(hex);
      this.dummy.position.copy(placePositionOnTerrain(position, this.terrain));
      this.dummy.updateMatrix();
      this.endgameModel!.placeSpire(index, this.dummy.matrix, false);
    });
    this.endgameModel.needsUpdate();
    this.endgameModel.updateAnimations(frame.finished ? 0 : delta, { camera });
    this.endgameEffect.update(frame);
  }

  /**
   * Loads the spire model and the game-end veil's shaders, once: as the game's end nears, or when it has ended. A game
   * with no spire tiles asks for neither before then.
   */
  public prepareGameEnd(): void {
    if (this.gameEndRequested || this.destroyed) return;
    this.gameEndRequested = true;
    if (!this.models.size && !this.loadingLayers.size && !this.endgameModel && !this.endgameLoading) {
      this.startModelLoad("surface", 2);
    }
  }

  public async prepare(): Promise<void> {
    while (this.loadingLayers.size > 0 || this.endgameLoading) {
      await Promise.all([...this.loadingLayers.values(), ...(this.endgameLoading ? [this.endgameLoading] : [])]);
    }
  }

  public getEndgameSnapshot() {
    return this.endgameEffect?.getSnapshot() ?? null;
  }

  private clearEndgame(): void {
    this.endgameEffect?.setPlan(null);
    this.endgamePlan = null;
    this.endgameFailed = false;
    for (const model of this.models.values()) model.group.visible = this.modelVisible;
  }

  public hover(tile: { col: number; row: number } | null): void {
    const match =
      tile && this.placements.find(({ hex }) => !hex.dormant && hex.col === tile.col && hex.row === tile.row);
    if (match) this.plates.setHover(spirePlateId(match.hex));
    else this.plates.clearHover();
  }

  public setModelVisible(visible: boolean): void {
    this.modelVisible = visible;
    for (const model of this.models.values()) model.group.visible = visible;
    this.refreshPlates();
  }

  public update(delta: number, camera?: Camera): void {
    for (const model of this.models.values()) model.updateAnimations(delta, { camera });
  }

  public destroy(): void {
    this.destroyed = true;
    this.subscriptions.forEach((unsubscribe) => unsubscribe());
    this.clearPlacements();
    this.plates.dispose();
    this.clearEndgame();
    this.endgameEffect?.dispose();
    this.endgameModel?.dispose();
    this.endgameEffect = null;
    this.endgameModel = null;
    for (const model of this.models.values()) model.dispose();
    this.models.clear();
    this.capacities.clear();
  }

  private refresh(): void {
    if (this.destroyed) return;
    const tiles = this.getSpireHexes();
    this.clearPlacements();
    for (const model of this.models.values()) model.setCount(0);
    if (!tiles.length) {
      this.refreshPlates();
      return;
    }

    const byLayer = new Map<SpireLayerVariant, SpireHex[]>();
    for (const tile of tiles) {
      const group = byLayer.get(tile.layer);
      if (group) group.push(tile);
      else byLayer.set(tile.layer, [tile]);
    }

    let lightIndex = 0;
    for (const [layer, layerTiles] of byLayer) {
      const model = this.models.get(layer);
      const capacity = this.capacities.get(layer) ?? 0;
      if (!model || layerTiles.length > capacity) {
        if (!this.loadingLayers.has(layer)) {
          afterWorldInteractive(() => {
            if (!this.loadingLayers.has(layer) && !this.destroyed) this.startModelLoad(layer, layerTiles.length);
          });
        }
        continue;
      }
      layerTiles.forEach((tile, slot) => {
        this.placeSpire(model, tile, slot, lightIndex++);
      });
      model.setCount(layerTiles.length);
      model.needsUpdate();
    }
    this.refreshPlates();
  }

  private placeSpire(model: SpireModel, hex: SpireHex, slot: number, lightIndex: number): void {
    const position = this.getSpirePosition(hex);
    this.dummy.position.copy(position);
    this.dummy.updateMatrix();
    model.placeSpire(slot, this.dummy.matrix, hex.dormant);
    this.placements.push({ hex, position, labelHeight: model.labelHeight });
    if (!hex.dormant) this.groundLights?.set(spireLightKey(lightIndex), position.x, position.z, SPIRE_GROUND_LIGHT);
  }

  private refreshPlates(): void {
    if (this.destroyed || !this.modelVisible) {
      this.plates.retainOnly([]);
      return;
    }
    const placed: number[] = [];
    for (const { hex, position, labelHeight } of this.placements) {
      if (hex.dormant) continue;
      const entityId = spirePlateId(hex);
      const platePosition = position.clone();
      platePosition.y += labelHeight;
      this.plates.setLabel({ entityId, position: platePosition, plate: spirePlate() });
      placed.push(entityId);
    }
    this.plates.retainOnly(placed);
  }

  private getSpirePosition(hex: SpireHex) {
    const position = getWorldPositionForHex({ col: hex.col - FELT_CENTER(), row: hex.row - FELT_CENTER() });
    return placePositionOnTerrain(position, this.terrain);
  }

  public async prewarmExploreModel(): Promise<void> {
    if (this.destroyed || this.models.has("surface")) return;
    if (!this.loadingLayers.has("surface"))
      this.startModelLoad("surface", Math.max(this.capacities.get("surface") ?? 0, 1));
    await this.loadingLayers.get("surface");
  }

  private startModelLoad(layer: SpireLayerVariant, capacity: number): void {
    const task = this.loadModel(layer, capacity).then((loaded) => {
      this.loadingLayers.delete(layer);
      if (loaded) this.refresh();
    });
    this.loadingLayers.set(layer, task);
  }

  private async loadModel(layer: SpireLayerVariant, capacity: number): Promise<boolean> {
    try {
      const [{ createSpireKit }, { SpireModel }] = await loadSpireRuntime();
      if (this.destroyed) return false;
      const layerCount = this.getSpireHexes().filter((tile) => tile.layer === layer).length;
      const nextCapacity = Math.max(capacity, layerCount);
      const nextModel = new SpireModel(createSpireKit(layer), nextCapacity);
      try {
        await this.compilePipelines(nextModel.group, this.scene);
      } catch (error) {
        nextModel.dispose();
        throw error;
      }
      if (this.destroyed) {
        nextModel.dispose();
        return false;
      }
      this.models.get(layer)?.dispose();
      this.capacities.set(layer, nextCapacity);
      this.models.set(layer, nextModel);
      nextModel.group.visible = this.modelVisible;
      this.scene.add(nextModel.group);
      this.refresh();
      if (!this.endgameModel && !this.endgameLoading) {
        const targetLayers = this.endgamePlan ? this.resolveEndgameLayers(this.endgamePlan) : [layer, layer];
        await this.startEndgameLoad(targetLayers);
      }
      return !this.destroyed;
    } catch (error) {
      console.error("[SpireManager] Failed to load spire model", error);
      return false;
    }
  }

  private startEndgameLoad(layers: readonly SpireLayerVariant[]): Promise<void> {
    const task = this.loadEndgameModel(layers).finally(() => {
      if (this.endgameLoading === task) this.endgameLoading = null;
    });
    this.endgameLoading = task;
    return task;
  }

  private async loadEndgameModel(layers: readonly SpireLayerVariant[]): Promise<void> {
    try {
      const [{ createSpireKit }, { SpireModel }] = await loadSpireRuntime();
      if (this.destroyed) return;
      const rig = new EndgameSpireRig(layers, (layer, capacity) => new SpireModel(createSpireKit(layer), capacity));
      await this.prepareEndgame(rig, layers);
      this.endgameFailed = false;
      if (!this.destroyed && this.endgamePlan) this.refresh();
    } catch (error) {
      this.endgameFailed = true;
      console.error("[SpireManager] Failed to load endgame spire model", error);
    }
  }

  private async prepareEndgame(model: EndgameSpireRig, layers: readonly SpireLayerVariant[]): Promise<void> {
    for (let i = 0; i < layers.length; i++) model.placeSpire(i, new Matrix4(), false);
    model.setCount(layers.length);
    model.needsUpdate();
    const effect = new MapEndPresentation(model, this.terrain);
    try {
      await effect.prepare(this.compilePipelines, this.scene);
    } catch (error) {
      effect.dispose();
      model.dispose();
      throw error;
    }
    if (this.destroyed) {
      effect.dispose();
      model.dispose();
      return;
    }
    this.endgameEffect?.dispose();
    this.endgameModel?.dispose();
    this.endgameModel = model;
    this.endgameEffect = effect;
    this.scene.add(effect.object3d);
  }

  private resolveEndgameLayers(plan: EndgamePlan): SpireLayerVariant[] {
    if (!plan.sources.length) return ["surface", "surface"];
    const offset = FELT_CENTER();
    return plan.sources.map(
      (source) =>
        spireLayerForDepth(this.depthForHex({ col: source.col + offset, row: source.row + offset })) ?? "surface",
    );
  }

  private getSpireHexes(): SpireHex[] {
    const native = this.nativeSpireHexes();
    if (
      !this.endgamePlan ||
      !this.endgameModel ||
      !this.endgameModel.supportsLayers(this.resolveEndgameLayers(this.endgamePlan))
    )
      return native;
    const offset = FELT_CENTER();
    return native.filter(
      (hex) => !this.endgamePlan!.sources.some((p) => p.col === hex.col - offset && p.row === hex.row - offset),
    );
  }

  private nativeSpireHexes(): SpireHex[] {
    const hexes: SpireHex[] = [];
    for (const tile of this.projection.getTiles(activeMapLayer())) {
      if (!isSpireTile(tile.occupierType)) continue;
      const layer = spireLayerForDepth(this.depthForHex(tile.hexCoords));
      if (!layer) continue;
      hexes.push({
        col: tile.hexCoords.col,
        row: tile.hexCoords.row,
        dormant: tile.occupierType === TileOccupier.DormantSpire,
        entityId: tile.occupierId ?? 0,
        layer,
      });
    }
    return hexes;
  }

  private clearPlacements(): void {
    this.placements.forEach((_, index) => this.groundLights?.remove(spireLightKey(index)));
    this.placements = [];
  }
}

const spireLightKey = (index: number) => `spire:${index}`;

const spirePlateId = (hex: SpireHex): number => {
  if (hex.entityId > 0) return hex.entityId;
  const offset = FELT_CENTER();
  return ((hex.col - offset + 0x8000) << 16) | (hex.row - offset + 0x8000);
};

const spirePlate = (): MapPlate => ({
  kind: "structure",
  relation: "neutral",
  name: SPIRE_WORDS.title,
  named: false,
  owner: "",
  guards: null,
  arrivals: [],
  icon: "spire",
});

const NO_MAP_PLATES: MapPlateScope = {
  setLabel: () => {},
  setPosition: () => {},
  removeLabel: () => {},
  removeMany: () => {},
  retainOnly: () => {},
  clear: () => {},
  setHover: () => {},
  clearHover: () => {},
  dispose: () => {},
};
