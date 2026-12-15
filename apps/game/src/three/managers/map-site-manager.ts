import { SIDE_HEX, type Side } from "@/tokens";
import { DEEP_SITE_FACES, deepSitePlatePay } from "@/ui/features/frontier/deep/deep-site-faces";
import { words } from "@/ui/design-system/kit/words";
import type { IconMeaning } from "@/ui/design-system/icon";
import {
  DEEP_DEPTH,
  configManager,
  mapDay,
  isViewerOwner,
  journeyDistance,
  readDefaultTick,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import {
  accountAspect,
  deepGateTiles,
  nativeRuleConstants,
  readDeepMap,
  safeInteger,
  viewerAspects,
  deepSiteHolder,
  type DeepSiteView,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import { accountAddress } from "@/hooks/store/use-account-store";
import { onSidesChanged, sideOf, watchedSide } from "@/utils/entity-ownership";
import { isWatching } from "@/utils/can-issue-orders";
import {
  DEEP_BEASTS,
  aspectName,
  aspects,
  beastModel,
  catalogAspectId,
  type AspectId,
  deepSites,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION,
} from "@bibliothecadao/types";
import type { MapPlateInput, MapPlateScope } from "../map-plates/map-plate-layer";
import {
  plateTroopType,
  plateWatched,
  type MapPlate,
  type PlateWatched,
  type StructurePlate,
} from "../map-plates/map-plate-model";
import { beastMeaning, structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { watchPlayerNames } from "@/hooks/use-player-profile";
import { PLATE_CLEARANCE } from "./structure-visible-presentation";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { presentResult } from "@/three/presented-results";
import { activeMapLayer } from "@/three/map-layer";
import { DeepLandmarkModel, loadDeepLandmark } from "../structures/deep-landmarks";
import { OrderStandard } from "../structures/order-standard";
import { DEEP_GATEWAY_HEIGHT } from "./deep-arena-manager";
import { RiggedBeastLayer, riggedBeastHeight, type WorldRiggedBeastPlacement } from "../structures/rigged-beasts";
import InstancedModel from "@/three/managers/instanced-model";
import { MAP_SITES, type MapSiteKind, mapSiteOf } from "@/config/map-sites";
import { FALLEN_REALM_MODEL_PATHS } from "../structures/frontier-beast";
import { RuinModel } from "../structures/ruin-model";
import { WELL_SHRINE_PATHS } from "../structures/well-shrine-kit";
import { FELT_CENTER } from "@/ui/config";
import {
  projectionChangesForLayer,
  type WorldSpatialProjection,
  type TileSpatialRenderable,
} from "@bibliothecadao/eternum/game-sync";
import { Box3, Object3D, Scene, type Camera } from "three";
import type { PipelineCompiler } from "../pipeline-compiler";
import type { AnimationVisibilityContext } from "../types/animation";
import { FLAT_TERRAIN_SURFACE, placePositionOnTerrain, type TerrainSurface } from "../terrain/terrain-surface";
import { getWorldPositionForHex } from "../utils";
import { gltfLoader } from "../utils/utils";
import { publishMapSelection } from "@/observability/map-selection";

/** A site the manager draws: which tiles it stands on, and the model it loads once a tile of it is seen. */
type DrawnSite = {
  key: string;
  name: string;
  stands: (tile: TileSpatialRenderable) => boolean;
  model: () => Promise<{ model: InstancedModel; height: number }>;
  scale: number;
};
type SiteHex = { col: number; row: number };

type PlacedSite = SiteHex & { entityId: number };

/**
 * Draws each Deep site where its tile says it stands. A
 * kind's model loads only once a tile of it is seen, so a game without them never requests the assets.
 */
export class MapSiteManager {
  private readonly dummy = new Object3D();
  private readonly models = new Map<DrawnSite["key"], InstancedModel>();
  private readonly loading = new Map<DrawnSite["key"], Promise<void>>();
  private readonly unsubscribe: () => void;
  private readonly unsubscribeRewards: () => void;
  private readonly unsubscribeChainTime: () => void;
  private readonly unsubscribeSides: () => void;
  private readonly unsubscribeNames: () => void;
  private drawnGates: ReturnType<typeof deepGateTiles> = [];
  private drawnSites = new Map<number, DeepSiteView>();
  private drawnDay: number | undefined;
  private drawnTick: number | undefined;
  private garrisoned = false;
  private standards?: OrderStandard;
  private readonly heights = new Map<DrawnSite["key"], number>();
  private modelVisible = true;
  private destroyed = false;
  private readonly sites: DrawnSite[] = [
    ...MAP_SITES.map((site) => ({
      key: site.kind,
      name: site.kind,
      stands: (tile: TileSpatialRenderable) => tile.occupierType === site.occupier,
      model: () => wellShrineSiteModel(site.kind),
      scale: 1,
    })),
    {
      key: EMPTY_REALM,
      name: words.emptyRealm.name,
      stands: (tile: TileSpatialRenderable) => tile.occupierType === TileOccupier.EmptyRealm,
      model: emptyRealmModel,
      scale: 1,
    },
    ...deepSites.map((kind) => ({
      key: `deep:${kind.key}`,
      name: kind.name,
      stands: (tile: TileSpatialRenderable) =>
        this.isDeepSiteOf(tile, kind.id) && this.beastTroops(tile.occupierId) === 0n,
      model: () => landmarkModel(kind.key, kind.name, ACTIVE),
      scale: 1,
    })),
  ];
  private readonly beasts: RiggedBeastLayer;

  constructor(
    private readonly scene: Scene,
    camera: Camera,
    private readonly projection: WorldSpatialProjection,
    private readonly store: NativeFactStore,
    private readonly plates: MapPlateScope,
    private readonly gates: MapPlateScope,
    private readonly emptyRealmPlates: MapPlateScope,
    private readonly terrain: TerrainSurface = FLAT_TERRAIN_SURFACE,
    private readonly compilePipelines: PipelineCompiler = async () => {},
  ) {
    this.beasts = new RiggedBeastLayer(scene, { camera, compilePipelines });
    this.unsubscribe = projection.subscribeTiles((changes) => {
      const onLayer = projectionChangesForLayer(changes, activeMapLayer());
      const touched = onLayer.some(
        ({ previous, current }) => isMapSite(previous?.occupierType) || isMapSite(current?.occupierType),
      );
      if (!touched) return;
      this.refresh();
      for (const { previous, current } of onLayer) {
        if (previous && isMapSite(previous.occupierType) && !isMapSite(current?.occupierType)) {
          presentResult(`site-gone:${previous.hexCoords.col},${previous.hexCoords.row}`);
        }
      }
    });
    this.unsubscribeRewards = store.subscribe((changes) => {
      const touched = changes.some(
        (change) =>
          change.model === "DeepSite" ||
          change.model === "GarrisonSlot" ||
          change.model === "DeepTick" ||
          change.model === "DeepDay" ||
          change.model === "DeepRules" ||
          change.model === "RaceRules" ||
          change.model === "BaneRules" ||
          change.model === "HomeAspect" ||
          change.model === "SliceRules" ||
          (change.model === "Guard" && this.guardsDeepSite(change.current ?? change.previous)) ||
          (change.model === "Structure" && (this.garrisoned || this.isDeepSite(change.current ?? change.previous))),
      );
      if (!changes.length || touched) this.refresh();
    });
    this.unsubscribeChainTime = useChainTimeStore.subscribe(() => {
      if (this.deepDay() !== this.drawnDay || (this.garrisoned && this.deepTick() !== this.drawnTick)) {
        this.refresh();
      }
    });
    this.unsubscribeSides = onSidesChanged(() => this.refresh());
    this.unsubscribeNames = watchPlayerNames(() => this.refresh());
    try {
      this.refresh();
    } catch (error) {
      this.destroy();
      throw error;
    }
  }

  public hover(tile: SiteHex | null): void {
    const site =
      tile &&
      this.projection
        .getTiles(activeMapLayer())
        .find(
          (row) =>
            row.hexCoords.col === tile.col &&
            row.hexCoords.row === tile.row &&
            row.occupierType === TileOccupier.DeepSite,
        );
    if (site) this.plates.setHover(site.occupierId);
    else this.plates.clearHover();
    const gate = tile && this.gateTiles().find(({ col, row }) => col === tile.col && row === tile.row);
    if (gate) this.gates.setHover(gate.aspect);
    else this.gates.clearHover();
    const place = tile
      ? this.emptyRealms().findIndex(({ hexCoords }) => hexCoords.col === tile.col && hexCoords.row === tile.row)
      : -1;
    if (place >= 0) this.emptyRealmPlates.setHover(place);
    else this.emptyRealmPlates.clearHover();
  }

  public setModelVisible(visible: boolean): void {
    this.modelVisible = visible;
    this.models.forEach((model) => (model.group.visible = visible));
    this.beasts.setVisible(visible);
    if (this.standards) this.standards.group.visible = visible;
    this.refreshPlates();
  }

  public resetLayer(): void {
    this.refresh();
  }

  public destroy(): void {
    this.destroyed = true;
    this.unsubscribe();
    this.unsubscribeRewards();
    this.unsubscribeChainTime();
    this.unsubscribeSides();
    this.unsubscribeNames();
    this.plates.dispose();
    this.gates.dispose();
    this.emptyRealmPlates.dispose();
    this.models.forEach((model) => model.dispose());
    this.models.clear();
    this.beasts.dispose();
    this.standards?.dispose();
    this.standards = undefined;
  }

  private refresh(): void {
    if (this.destroyed) return;
    this.drawnDay = this.deepDay();
    this.drawnTick = this.deepTick();
    const reading = readDeepMap(this.store, readDefaultTick(), configManager.getActiveGameId());
    if (reading.status === "syncing") return;
    const sitesById = new Map("sites" in reading ? reading.sites.map((site) => [safeInteger(site.id), site]) : []);
    this.drawnSites = sitesById;
    const game_id = configManager.getActiveGameId();
    this.drawnGates =
      reading.status === "settling" || reading.status === "ready"
        ? deepGateTiles(
            this.store.require("DeepRules", { game_id }),
            reading.day,
            this.store.require("SettlementRules", { game_id }).spacing,
          )
        : [];
    this.garrisoned = [...sitesById.values()].some((view) => view.garrisons.length > 0);
    this.refreshPlates();
    const heldSites: Array<{ hex: PlacedSite; site: DeepSiteView }> = [];
    for (const site of this.sites) {
      const hexes = this.siteHexes(site);
      if (site.key.startsWith("deep:")) {
        for (const hex of hexes) {
          const view = sitesById.get(hex.entityId);
          if (view && view.garrisons.length > 0) heldSites.push({ hex, site: view });
        }
      }
      const model = this.models.get(site.key);
      if (!model) {
        if (hexes.length > 0) this.load(site);
        continue;
      }
      const previous = model.getCount();
      hexes.forEach((hex, index) => {
        model.setMatrixAt(index, this.placement(hex, site.scale));
        if (model instanceof DeepLandmarkModel) {
          model.setHolderColorAt(index, this.holderColor(sitesById.get(hex.entityId)));
        }
      });
      for (let index = hexes.length; index < previous; index += 1) model.removeInstance(index);
      model.setCount(hexes.length);
      model.needsUpdate();
    }
    this.refreshBeasts();
    this.refreshStandards(heldSites);
    publishMapSelection({
      drawnSites: this.drawnKinds(),
      siteHexes: this.kindHexes(),
      drawnDeepRings: [...sitesById.values()].map(({ ring, kind }) => ({ ring, kind })),
    });
  }

  private drawnKinds(): Record<string, number> {
    const drawn = (key: string) => this.models.get(key)?.getCount() ?? 0;
    const standing = this.standingBeastIds();
    const beasts = (kind: number) => this.guardedHexes(kind).filter((hex) => standing.has(hex.entityId)).length;
    return Object.fromEntries(deepSites.map(({ key, id }) => [`deep:${key}`, drawn(`deep:${key}`) + beasts(id)]));
  }

  private standingBeastIds(): Set<number> {
    const standing = new Set<number>();
    this.beasts.forEachMountedEntityId((entityId) => standing.add(entityId));
    return standing;
  }

  private kindHexes(): Record<string, { col: number; row: number; entity: number }> {
    const drawn = [...this.drawnSites.values()];
    return Object.fromEntries(
      deepSites.flatMap((kind) => {
        const site =
          drawn.find((each) => each.kind === kind.id && deepSiteHolder(this.store, each) !== 0n) ??
          drawn.find((each) => each.kind === kind.id);
        if (!site) return [];
        const entity = safeInteger(site.id);
        const tile = this.projection.getTiles(activeMapLayer()).find((tile) => tile.occupierId === entity);
        return tile ? [[`deep:${kind.key}`, { col: tile.hexCoords.col, row: tile.hexCoords.row, entity }]] : [];
      }),
    );
  }

  private refreshPlates(): void {
    if (this.destroyed) return;
    const sites = this.modelVisible
      ? this.projection
          .getTiles(activeMapLayer())
          .filter((tile) => tile.occupierType === TileOccupier.DeepSite)
          .slice(0, SITE_CAPACITY)
      : [];
    const gate = this.viewerGate();
    const placed: number[] = [];
    for (const tile of sites) {
      const view = this.drawnSites.get(tile.occupierId);
      if (!view) continue;
      const plate = this.deepPlate(tile, view, gate);
      if (!plate) continue;
      this.plates.setLabel(plate);
      placed.push(safeInteger(plate.entityId));
    }
    this.plates.retainOnly(placed);
    this.refreshGates();
    this.refreshEmptyRealms();
  }

  private refreshEmptyRealms(): void {
    const places = this.modelVisible ? this.emptyRealms() : [];
    places.forEach(({ hexCoords }, place) => {
      const position = getWorldPositionForHex({
        col: hexCoords.col - FELT_CENTER(),
        row: hexCoords.row - FELT_CENTER(),
      });
      placePositionOnTerrain(position, this.terrain, (this.heights.get(EMPTY_REALM) ?? 0) + PLATE_CLEARANCE);
      this.emptyRealmPlates.setLabel({ entityId: place, position, plate: EMPTY_REALM_PLATE });
    });
    this.emptyRealmPlates.retainOnly(places.keys());
  }

  private emptyRealms(): TileSpatialRenderable[] {
    return this.projection
      .getTiles(activeMapLayer())
      .filter((tile) => tile.occupierType === TileOccupier.EmptyRealm)
      .toSorted((left, right) => left.spatialId.localeCompare(right.spatialId));
  }

  private refreshGates(): void {
    const gates = this.modelVisible ? this.gateTiles() : [];
    if (gates.length === 0) return this.gates.retainOnly([]);
    const own = viewerAspects(this.store, configManager.getActiveGameId(), accountAddress() ?? null);
    for (const gate of gates) {
      const position = getWorldPositionForHex({ col: gate.col - FELT_CENTER(), row: gate.row - FELT_CENTER() });
      placePositionOnTerrain(position, this.terrain, DEEP_GATEWAY_HEIGHT + PLATE_CLEARANCE);
      this.gates.setLabel({ entityId: gate.aspect, position, plate: gatePlate(gate.aspect, own.has(gate.aspect)) });
    }
    this.gates.retainOnly(aspects.map(({ id }) => id));
  }

  private gateTiles(): ReturnType<typeof deepGateTiles> {
    return activeMapLayer() ? [] : this.drawnGates;
  }

  private viewerGate(): SiteHex | null {
    const gates = this.gateTiles();
    if (gates.length === 0 || isWatching()) return null;
    const aspect = accountAspect(this.store, configManager.getActiveGameId(), accountAddress() ?? null);
    return gates.find((gate) => gate.aspect === aspect) ?? null;
  }

  private deepPlate(tile: TileSpatialRenderable, view: DeepSiteView, gate: SiteHex | null): MapPlateInput {
    const kind = deepSites.find((candidate) => candidate.id === view.kind);
    if (!kind) throw new Error("Unknown Deep site kind");
    const position = getWorldPositionForHex({
      col: tile.hexCoords.col - FELT_CENTER(),
      row: tile.hexCoords.row - FELT_CENTER(),
    });
    placePositionOnTerrain(position, this.terrain, this.plateHeight(tile.occupierId, kind.key) + PLATE_CLEARANCE);
    const plate = this.sitePlate(kind, view);
    return { entityId: tile.occupierId, position, plate: gate ? { ...plate, distance: hexesFrom(gate, tile) } : plate };
  }

  private sitePlate(kind: DeepKind, view: DeepSiteView): StructurePlate {
    if (!view.settled) return plainPlate(kind, DEEP_SITE_FACES[kind.key].icon, words.deep.siteSettling);
    const holder = deepSiteHolder(this.store, view);
    if (holder !== 0n) return this.claimedPlate(kind, view, holder);
    if (view.beastTroops > 0n)
      return beastPlate(
        kind,
        view.beastTroops,
        view,
        this.ownerSide(0n, 0, ""),
        deepSitePlatePay(this.store, configManager.getActiveGameId(), view),
      );
    return plainPlate(kind, DEEP_SITE_FACES[kind.key].icon);
  }

  private claimedPlate(kind: DeepKind, site: DeepSiteView, owner: bigint): StructurePlate {
    const name = getPlayerDisplayName(owner);
    return {
      kind: "structure",
      ...this.ownerSide(owner, site.aspect, name),
      name: kind.name,
      named: true,
      owner: site.aspect ? words.ownerAndAspect(name, aspectName(site.aspect)) : name,
      icon: DEEP_SITE_FACES[kind.key].icon,
      crest: site.aspect ? catalogAspectId(site.aspect) : undefined,
      guards: site.garrisons
        .toSorted((left, right) => left.slot - right.slot)
        .map(({ troops }) => ({ type: plateTroopType(troops.category), tier: null, count: troopsOf(troops) })),
      arrivals: [],
    };
  }

  private ownerSide(owner: bigint, aspect: number, name: string): { relation: Side; watched?: PlateWatched } {
    const watched = plateWatched(watchedSide(owner), name);
    const viewer = accountAddress() ?? null;
    if (watched.watched || viewer === null) return { relation: "neutral", ...watched };
    return {
      relation: sideOf({
        isMine: isViewerOwner(owner, viewer),
        isAlly: aspect !== 0 && viewerAspects(this.store, configManager.getActiveGameId(), viewer).has(aspect),
        owner: { address: owner },
      }),
    };
  }

  private isDeepSite(row: { entity_id: bigint } | undefined): boolean {
    return row !== undefined && this.deepKindOf(safeInteger(row.entity_id)) !== undefined;
  }

  public async prewarmExploreSites(): Promise<void> {
    if (this.destroyed) return;
    const exploreKeys = new Set<string>(MAP_SITES.map((site) => site.kind));
    const pending: Promise<void>[] = [];
    for (const site of this.sites) {
      if (!exploreKeys.has(site.key) || this.models.has(site.key)) continue;
      this.load(site);
      const loading = this.loading.get(site.key);
      if (loading) pending.push(loading);
    }
    await Promise.all(pending);
  }

  private load(site: DrawnSite): void {
    if (this.loading.has(site.key)) return;
    const loading = site
      .model()
      .then(async ({ model, height }) => {
        if (this.destroyed) return model.dispose();
        await this.compilePipelines(model.group, this.scene);
        if (this.destroyed) return model.dispose();
        this.heights.set(site.key, height * site.scale);
        model.group.visible = this.modelVisible;
        this.scene.add(model.group);
        this.models.set(site.key, model);
        this.refresh();
      })
      .catch((error) => console.error(`[MapSiteManager] Failed to load the ${site.name} model`, error))
      .finally(() => this.loading.delete(site.key));
    this.loading.set(site.key, loading);
  }

  public updateAnimations(deltaSeconds: number, visibility?: AnimationVisibilityContext, paused = false): void {
    this.beasts.update(deltaSeconds, visibility, paused);
  }

  private refreshBeasts(): void {
    const standing = new Set<number>();
    for (const kind of deepSites) {
      const species = beastModel(DEEP_BEASTS[kind.key]);
      if (!this.beasts.hasSpecies(species)) {
        if (this.guardedHexes(kind.id).length > 0) this.loadBeast(species);
        continue;
      }
      for (const hex of this.guardedHexes(kind.id)) {
        standing.add(hex.entityId);
        this.beasts.mount(hex.entityId, this.beastPlacement(hex, kind.key));
      }
    }
    this.beasts.forEachMountedEntityId((entityId) => {
      if (!standing.has(entityId)) this.beasts.unmount(entityId);
    });
  }

  private loadBeast(species: ReturnType<typeof beastModel>): void {
    this.beasts
      .ensureSpecies(species)
      .then(() => this.refresh())
      .catch((error) => console.error(`[MapSiteManager] Failed to load the ${species} beast`, error));
  }

  private beastPlacement(hex: SiteHex, key: DeepKind["key"]): WorldRiggedBeastPlacement {
    const beast = DEEP_BEASTS[key];
    const position = getWorldPositionForHex({ col: hex.col - FELT_CENTER(), row: hex.row - FELT_CENTER() });
    return {
      species: beastModel(beast),
      position: placePositionOnTerrain(position, this.terrain),
      rotationY: 0,
      catalogScale: beast.scale,
      layer: DEEP_DEPTH,
    };
  }

  private guardedHexes(kind: number): PlacedSite[] {
    return this.projection
      .getTiles(activeMapLayer())
      .filter((tile) => this.isDeepSiteOf(tile, kind) && this.beastStands(tile.occupierId))
      .slice(0, SITE_CAPACITY)
      .map(({ hexCoords, occupierId }) => ({ col: hexCoords.col, row: hexCoords.row, entityId: occupierId }));
  }

  private siteHexes(site: DrawnSite): PlacedSite[] {
    return this.projection
      .getTiles(activeMapLayer())
      .filter((tile) => site.stands(tile))
      .slice(0, SITE_CAPACITY)
      .map(({ hexCoords, occupierId }) => ({ col: hexCoords.col, row: hexCoords.row, entityId: occupierId }));
  }

  private plateHeight(entityId: number, key: (typeof deepSites)[number]["key"]): number {
    if (this.beastStands(entityId)) return riggedBeastHeight(beastModel(DEEP_BEASTS[key]), DEEP_BEASTS[key].scale);
    return this.heights.get(`deep:${key}`) ?? 0;
  }

  private isDeepSiteOf(tile: TileSpatialRenderable, kind: number): boolean {
    return tile.occupierType === TileOccupier.DeepSite && this.deepKindOf(tile.occupierId) === kind;
  }

  /** A Deep site's kind, from its DeepSite row; none while that row is on its way. */
  private deepKindOf(entityId: number): number | undefined {
    return this.drawnSites.get(entityId)?.kind;
  }

  private deepDay(): number | undefined {
    const now = readDefaultTick();
    const calendar = now === undefined ? null : readExpeditionRules(this.store, configManager.getActiveGameId());
    return calendar && now !== undefined ? mapDay(calendar, now)?.index : undefined;
  }

  private beastTroops(entityId: number): bigint {
    return this.drawnSites.get(entityId)?.beastTroops ?? 0n;
  }

  private beastStands(entityId: number): boolean {
    return this.beastTroops(entityId) > 0n;
  }

  private deepTick(): number | undefined {
    const now = readDefaultTick();
    if (now === undefined) return undefined;
    const rules = this.store.get("SliceRules", { game_id: configManager.getActiveGameId() });
    const interval = rules ? Number(rules.tick_config.armies_tick_in_seconds) : 0;
    return interval > 0 ? Math.floor(now / interval) : undefined;
  }

  private guardsDeepSite(guard: { structure_id: bigint } | undefined): boolean {
    return (
      guard !== undefined &&
      this.store.get("DeepSite", { game_id: configManager.getActiveGameId(), entity_id: guard.structure_id }) !==
        undefined
    );
  }

  private holderColor(site: DeepSiteView | undefined): string | null {
    if (!site) return null;
    const holder = deepSiteHolder(this.store, site);
    if (holder === 0n) return null;
    const side = this.ownerSide(holder, site.aspect, "");
    return side.watched?.colour ?? SIDE_HEX[side.relation];
  }

  private refreshStandards(heldSites: readonly { hex: PlacedSite; site: DeepSiteView }[]): void {
    if (heldSites.length === 0) {
      if (this.standards) {
        this.standards.setCount(0);
        this.standards.needsUpdate();
      }
      return;
    }
    if (!this.standards) {
      this.standards = OrderStandard.standalone(SITE_CAPACITY * nativeRuleConstants.DEEP_GUARD_SLOTS);
      this.standards.group.visible = this.modelVisible;
      this.scene.add(this.standards.group);
      void this.standards
        .prepare()
        .catch((error) => console.error("[MapSiteManager] Failed to load guard signum art", error));
    }
    let slot = 0;
    const limit = SITE_CAPACITY * nativeRuleConstants.DEEP_GUARD_SLOTS;
    for (const { hex, site } of heldSites) {
      const count = site.garrisons.length;
      for (let index = 0; index < count && slot < limit; index += 1) {
        const garrison = site.garrisons[index]!;
        const home = this.store.get("Structure", {
          game_id: configManager.getActiveGameId(),
          entity_id: garrison.home,
        });
        const orderId = home?.metadata.order;
        this.standards.setMatrixAt(slot, this.standardPlacement(hex, index, count));
        this.standards.setOrderAt(slot, orderId);
        slot += 1;
      }
    }
    this.standards.setCount(slot);
    this.standards.needsUpdate();
  }

  private standardPlacement(hex: SiteHex, index: number, total: number) {
    const spread = total > 1 ? (index / (total - 1) - 0.5) * 1.15 : 0;
    const position = getWorldPositionForHex({ col: hex.col - FELT_CENTER(), row: hex.row - FELT_CENTER() });
    position.x += Math.sin(spread) * 0.78;
    position.z += Math.cos(spread) * 0.78;
    this.dummy.position.copy(placePositionOnTerrain(position, this.terrain));
    this.dummy.scale.setScalar(0.9);
    this.dummy.updateMatrix();
    return this.dummy.matrix;
  }

  private placement(hex: SiteHex, scale: number) {
    const position = getWorldPositionForHex({ col: hex.col - FELT_CENTER(), row: hex.row - FELT_CENTER() });
    this.dummy.position.copy(placePositionOnTerrain(position, this.terrain));
    this.dummy.scale.setScalar(scale);
    this.dummy.updateMatrix();
    return this.dummy.matrix;
  }
}

/** Sites a day's map can hold at once; the draw spaces them far below this. */
const SITE_CAPACITY = 64;

const ACTIVE = 1;

export const landmarkModel = async (key: (typeof deepSites)[number]["key"], name: string, activation: number) => {
  const landmark = await loadDeepLandmark(key, activation);
  const model = new DeepLandmarkModel(landmark, SITE_CAPACITY, name, activation);
  return { model, height: model.landmarkHeight };
};

export const wellShrineSiteModel = async (kind: MapSiteKind) => {
  const gltf = await gltfLoader.loadAsync(WELL_SHRINE_PATHS[kind]);
  return {
    model: new InstancedModel(gltf, SITE_CAPACITY, false, kind),
    height: new Box3().setFromObject(gltf.scene).max.y,
  };
};

const EMPTY_REALM = "empty-realm";

const emptyRealmModel = async () => {
  const [path] = FALLEN_REALM_MODEL_PATHS;
  const gltf = await gltfLoader.loadAsync(path);
  return { model: new RuinModel(gltf, SITE_CAPACITY), height: new Box3().setFromObject(gltf.scene).max.y };
};

const EMPTY_REALM_PLATE: StructurePlate = {
  kind: "structure",
  relation: "neutral",
  name: words.emptyRealm.name,
  named: false,
  owner: "",
  guards: null,
  arrivals: [],
  icon: structureMeaning(StructureType.Realm),
};

const isMapSite = (occupier: number | undefined): boolean =>
  mapSiteOf(occupier) !== null || occupier === TileOccupier.DeepSite || occupier === TileOccupier.EmptyRealm;

type DeepKind = (typeof deepSites)[number];

const hexesFrom = (gate: SiteHex, tile: TileSpatialRenderable): number =>
  journeyDistance({ x: gate.col, y: gate.row }, { x: tile.hexCoords.col, y: tile.hexCoords.row });

const troopsOf = (troops: { count: bigint }): number => Math.floor(Number(troops.count) / RESOURCE_PRECISION);

const plainPlate = (kind: DeepKind, icon: IconMeaning, reward?: string): StructurePlate => ({
  kind: "structure",
  relation: "neutral",
  name: kind.name,
  named: false,
  owner: "",
  guards: null,
  arrivals: [],
  icon,
  ...(reward ? { reward } : {}),
});

const beastPlate = (
  kind: DeepKind,
  troops: bigint,
  view: DeepSiteView | undefined,
  side: { relation: Side; watched?: PlateWatched },
  reward: string | undefined,
): StructurePlate => {
  const beast = DEEP_BEASTS[kind.key];
  const species = beastModel(beast);
  return {
    kind: "structure",
    ...side,
    name: kind.name,
    named: false,
    owner: "",
    place: kind.name,
    icon: beastMeaning(species),
    guards: [
      {
        type: plateTroopType(view?.guard?.troops.category),
        tier: null,
        count: troopsOf({ count: troops }),
        beast: species,
      },
    ],
    ...(reward ? { reward } : {}),
    arrivals: [],
  };
};

const gatePlate = (aspect: AspectId, own: boolean): MapPlate => ({
  kind: "structure",
  relation: own ? "own" : "neutral",
  name: aspectName(aspect),
  named: true,
  owner: words.deep.gate,
  icon: "portal",
  crest: aspect,
  guards: null,
  arrivals: [],
});
