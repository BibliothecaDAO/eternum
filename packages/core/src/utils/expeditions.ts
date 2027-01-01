import { Biome, type BiomeClimateConfig } from "./biome/biome";
import { siteBeastFamily, veilBossAt } from "./frontier-beast";
import { ambushDamage, powerEffects, takeHit } from "./boss-powers";
import { currentArmy } from "./deep";
import { deepViewFor, isDeepTile } from "./deep-geometry";
import { entityHomeNamespace } from "./entity-home";
import { reachableDepth } from "./realm-research";
import {
  RESOURCE_PRECISION_BIGINT,
  TroopType,
  VEIL_BOSSES,
  BiomeType,
  MAX_U32,
  ResourcesIds,
  type MapLayer,
} from "@bibliothecadao/types";
import { readBoonPercent } from "../client/views/boons";
import type { NativeFactStore } from "../client/native-fact-store";
import { nativeReleaseConstants, type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { gameReleaseReached } from "./game-release";
import { type ContractAddress, getNeighborHexes, StructureType } from "@bibliothecadao/types";
import { getBlockTimestamp } from "./timestamp";
import { journeyDistance } from "./travel";
import { dayOf, mapDay } from "./days";
import { nativeRingConstants, nativeSurfaceLand } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { previewSiteReward } from "../../../../contracts/l3/world-native/schema/site-previews.gen";

import type { SiteKind } from "./site-kind";
import { entityMapPosition } from "./tile";
import { isViewerOwner } from "./viewer";

export type { SiteKind };

export * from "./days";

export type ExpeditionRules = NonNullable<ReturnType<typeof readExpeditionRules>>;

type ExpeditionRuleModel = "SliceRules" | "GameRegistry" | "SettlementRules";
type ExpeditionRuleReader = (model: ExpeditionRuleModel) => Record<string, unknown> | undefined;

/** One reader for the season's calendar and grid, from the native store or Herald's fold. */
export const readExpeditionRules = (
  source: Pick<NativeFactStore, "get"> | ExpeditionRuleReader,
  gameId: number,
): {
  dayUnitSeconds: number;
  spacing: number;
  startMainAt: number;
  endAt: number;
  scheduledEndAt: number;
  seed: bigint;
} | null => {
  const read: ExpeditionRuleReader =
    typeof source === "function" ? source : (model) => source.get(model, { game_id: gameId });
  const rules = read("SliceRules");
  const game = read("GameRegistry");
  if (!rules && game) throw new Error("Game subscription requires its rules");
  if (!rules || Number(rules.day_unit_seconds) === 0) return null;
  const settlement = read("SettlementRules");
  if (!game || !settlement || Number(settlement.spacing) <= 0)
    throw new Error("Expedition scope requires game and settlement rules");
  return {
    dayUnitSeconds: Number(rules.day_unit_seconds),
    spacing: Number(settlement.spacing),
    startMainAt: Number(game.start_main_at),
    endAt: Number(game.end_at),
    scheduledEndAt: Number(game.scheduled_end_at),
    seed: BigInt(game.seed as bigint | string),
  };
};

/** A guarded Frontier site's kind is its structure category. */
const SITE_KINDS = new Map<number, SiteKind>([
  [StructureType.Camp, "Camp"],
  [StructureType.Rift, "Rift"],
  [StructureType.Ruin, "Ruin"],
  [StructureType.Beasts, "Beasts"],
  [StructureType.VeilBoss, "VeilBoss"],
  [StructureType.DeepShadow, "DeepShadow"],
]);
/** Whether a structure category is a guarded Frontier site. */
export const isGuardedSite = (category: number): boolean => SITE_KINDS.has(category);
export const siteKindOf = (category: number): SiteKind => {
  const kind = SITE_KINDS.get(category);
  if (!kind) throw new Error(`Structure category ${category} is not a guarded site`);
  return kind;
};

/** A standing site's reward from the generated Cairo formula; a clear's actual credit lives in its receipt. */
export const siteReward = (
  store: Pick<NativeFactStore, "get" | "require">,
  site: Pick<
    NativeRows["ExpeditionSite"],
    "category" | "initial_guard_count" | "clear" | "game_id" | "entity_id" | "col" | "row"
  >,
): { resourceType: ResourcesIds; amount: bigint } | null | undefined => {
  if (site.clear || site.category === StructureType.VeilBoss) return null;
  const depth = siteDepth(store, site);
  if (depth === HOLLOW_DEPTH) return null;
  const family = siteBeastFamily(store, site, depth);
  if (!family) return undefined;
  const rules = store.get("RingRules", {
    game_id: site.game_id,
    layer: depth,
    ring: siteRing(store, site),
  });
  return rules && previewSiteReward(site.category, site.initial_guard_count, family === "band", rules.pay_percent);
};

export const siteHoldsOath = (
  store: Pick<NativeFactStore, "get" | "require">,
  site: Pick<NativeRows["ExpeditionSite"], "category" | "clear" | "game_id" | "entity_id" | "row">,
): boolean => {
  const depth = siteDepth(store, site);
  return site.clear === null && siteBeastFamily(store, site, depth) === "band" && depth < DEEP_DEPTH;
};

const siteSpacing = (store: Pick<NativeFactStore, "require">, gameId: number): number => {
  const { spacing } = store.require("SettlementRules", { game_id: gameId });
  if (spacing <= 0) throw new Error("Site rewards require positive expedition spacing");
  return spacing;
};

const siteDepth = (
  store: Pick<NativeFactStore, "require">,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "row">,
): number => expeditionDepth({ spacing: siteSpacing(store, site.game_id) }, { y: site.row });

const siteRing = (
  store: Pick<NativeFactStore, "require">,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "col" | "row">,
): number => expeditionRing({ spacing: siteSpacing(store, site.game_id) }, site);

/** The expedition map is laid out in bands of `spacing` rows, four per day: surface, then Ethereal I to III. */
const expeditionBand = (rules: Pick<ExpeditionRules, "spacing">, coord: { y: number }): number =>
  Math.floor(coord.y / rules.spacing);

export const mapDayIndexOf = (rules: Pick<ExpeditionRules, "spacing">, row: number): number =>
  Math.floor(expeditionBand(rules, { y: row }) / 4);

/** The depth a tile of the expedition map lies at, as the contract's depth_rules_at reads it. */
export const expeditionDepth = (rules: Pick<ExpeditionRules, "spacing">, coord: { y: number }): MapLayer =>
  EXPEDITION_LAYERS[expeditionBand(rules, coord) % EXPEDITION_LAYERS.length] ?? 0;

type ExpeditionTile = { col: number; row: number };

export const expeditionCenter = (rules: Pick<ExpeditionRules, "spacing">, tile: ExpeditionTile): ExpeditionTile => {
  const centerOf = (at: number) => Math.floor(at / rules.spacing) * rules.spacing + Math.floor(rules.spacing / 2);
  return { col: centerOf(tile.col), row: centerOf(tile.row) };
};

export const expeditionRing = (rules: Pick<ExpeditionRules, "spacing">, tile: ExpeditionTile): number => {
  const { DARK, RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
  const center = expeditionCenter(rules, tile);
  const steps = journeyDistance({ x: tile.col, y: tile.row }, { x: center.col, y: center.row });
  const outward = Math.ceil(Math.max(steps, 1) / RING_WIDTH_STEPS);
  if (outward > RING_COUNT) return DARK;
  return expeditionDepth(rules, { y: tile.row }) === 0 ? outward : DARK - outward;
};

export const isNearHome = (rules: Pick<ExpeditionRules, "spacing">, tile: ExpeditionTile): boolean =>
  expeditionDepth(rules, { y: tile.row }) === 0 && expeditionRing(rules, tile) === 1;

export const isInTheDark = (rules: Pick<ExpeditionRules, "spacing">, tile: ExpeditionTile): boolean =>
  expeditionDepth(rules, { y: tile.row }) < DEEP_DEPTH && expeditionRing(rules, tile) === nativeRingConstants.DARK;

export type AmbushRisk = { low: number; high: number; wipe: "certain" | "possible" | "none" };

export function ambushRisk(
  store: Pick<NativeFactStore, "get" | "absenceKnown">,
  gameId: number,
  tile: ExpeditionTile,
  army: { explorer_id: bigint; owner: bigint; troops: { count: bigint } },
): AmbushRisk | undefined {
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return undefined;
  const layer = expeditionDepth(rules, { y: tile.row });
  const ring = expeditionRing(rules, tile);
  const center = expeditionCenter(rules, tile);
  if (layer >= DEEP_DEPTH || (layer === VEIL_DEPTH && tile.col === center.col && tile.row === center.row))
    return undefined;
  const row = store.get("RingRules", { game_id: gameId, layer, ring });
  if (!row) return undefined;
  if (ring !== nativeRingConstants.DARK) {
    if (layer === 0 && !row.discovery.band_bps && !row.discovery.rift_bps) return undefined;
    if (layer === VEIL_DEPTH && VEIL_BOSSES[veilBossAt(rules, tile)].troop !== TroopType.Archer) return undefined;
    if (layer === HOLLOW_DEPTH && ring !== nativeRingConstants.RING_COUNT) return undefined;
  }
  const warrior = readBoonPercent(store, gameId, army.owner, mapDayIndexOf(rules, tile.row), "Warrior");
  if (!warrior.known) return undefined;
  const { percent } = warrior.known;
  const growth = darkGrowthPercent(store, gameId, tile) ?? 0;
  const base = Math.floor((row.troops * (100 + growth)) / 100);
  const spread = Math.floor((base * row.spread_percent) / 100);
  const shield = powerEffects(store, gameId, { id: army.explorer_id, slot: 0 })?.shield ?? 0n;
  const count = army.troops.count;
  const loss = (guards: number) => {
    const sent = Math.floor((guards * percent) / 100);
    return takeHit(count, shield, ambushDamage(BigInt(sent) * RESOURCE_PRECISION_BIGINT)).lost;
  };
  const low = loss(base - spread);
  const high = loss(base + spread);
  return {
    low: Number(low / RESOURCE_PRECISION_BIGINT),
    high: Number(high / RESOURCE_PRECISION_BIGINT),
    wipe: low === count ? "certain" : high === count ? "possible" : "none",
  };
}

export const DARK_GROWTH_MODELS = [
  "ExpeditionDark",
  "RingRules",
  "SliceRules",
  "GameRegistry",
  "SettlementRules",
] as const;

export const darkGrowthPercent = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  tile: ExpeditionTile,
): number | undefined => {
  const rules = readExpeditionRules(store, gameId);
  if (!rules || !isInTheDark(rules, tile)) return undefined;
  const ring = store.get("RingRules", {
    game_id: gameId,
    layer: expeditionDepth(rules, { y: tile.row }),
    ring: nativeRingConstants.DARK,
  });
  const dark = store.get("ExpeditionDark", { game_id: gameId, alt: false, ...expeditionCenter(rules, tile) });
  return ring && ring.growth_percent * (dark?.opened ?? 0);
};

/** An Ethereal layer, I to III: a Frontier depth below the day's surface. */
export type EtherealLayer = 1 | 2 | 3;
const LAYER_DEPTHS = { 0: 0, 1: 1, 2: 2, 3: 3 } as const satisfies Record<MapLayer, 0 | EtherealLayer>;
export const EXPEDITION_LAYERS: readonly (0 | EtherealLayer)[] = Object.values(LAYER_DEPTHS);
export const ETHEREAL_LAYERS: readonly EtherealLayer[] = EXPEDITION_LAYERS.filter(
  (depth): depth is EtherealLayer => depth > 0,
);
export const VEIL_DEPTH = 1 satisfies EtherealLayer;
export const HOLLOW_DEPTH = 2 satisfies EtherealLayer;
export const DEEP_DEPTH = 3 satisfies EtherealLayer;

/**
 * The Ethereal layer an army stands in, by the same depth the terrain and the spire read; none on the day's surface or
 * in a game without expeditions.
 */
export const armyEtherealLayer = (
  store: Pick<NativeFactStore, "get" | "entityOccupancy">,
  gameId: number,
  explorerId: number | bigint,
): EtherealLayer | undefined => {
  const rules = readExpeditionRules(store, gameId);
  const layer = rules ? expeditionDepth(rules, entityMapPosition(store, gameId, explorerId)) : 0;
  return layer === 0 ? undefined : (layer as EtherealLayer);
};

/**
 * Whether a tile lies in the Ethereal layer, which the terrain draws with its ethereal surface: Eternum's other map
 * layer, or a Frontier depth below the day's surface (Ethereal I to III, a region down the same map).
 */
export const isEtherealTile = (rules: ExpeditionRules | null, hex: { row: number; alt: boolean }): boolean =>
  hex.alt || (rules !== null && expeditionDepth(rules, { y: hex.row }) > 0);

const sharedDeepRules = (store: Pick<NativeFactStore, "get"> | null, gameId: number) =>
  store?.get("DeepRules", { game_id: gameId });

export const hasSharedDeep = (store: Pick<NativeFactStore, "get"> | null, gameId: number): boolean =>
  sharedDeepRules(store, gameId) !== undefined;

export const cameraLayer = (
  rules: Pick<ExpeditionRules, "spacing"> | null,
  store: Pick<NativeFactStore, "get"> | null,
  gameId: number,
  hex: { col: number; row: number; alt: boolean } | null,
): MapLayer => {
  if (!rules || !hex || hex.alt) return 0;
  const deep = sharedDeepRules(store, gameId);
  if (deep && isDeepTile(rules.spacing, deep, hex)) return 3;
  const depth = expeditionDepth(rules, { y: hex.row });
  if (depth === 3) return deep ? 3 : 2;
  return depth;
};

/**
 * Whether an army going from one tile to another passes through a spire instead of walking: onto the other map layer
 * (a spire's travel), or into another expedition region (a spire's portal to the Ethereal layer, which the contract
 * places a region down the same map). Regions lie a spacing apart with void between, so no walk joins two.
 */
export const isArmyCrossing = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  from: { col: number; row: number; alt: boolean },
  to: { col: number; row: number; alt: boolean },
): boolean => {
  if (from.alt !== to.alt) return true;
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return false;
  const region = ({ col, row }: { col: number; row: number }) =>
    `${Math.floor(col / rules.spacing)}:${expeditionBand(rules, { y: row })}`;
  return region(from) !== region(to);
};

/**
 * When today's expedition ends, where the contract rolls every army and site over; before the season, when it starts.
 */
export const expeditionDayEndsAt = (rules: ExpeditionRules, nowSeconds: number): number =>
  dayOf(rules, nowSeconds)?.end ?? (nowSeconds < rules.startMainAt ? rules.startMainAt : Infinity);

/** Army lifetime follows its allocation day, independent of its position. */
export const isCurrentExpeditionArmy = (
  rules: ExpeditionRules,
  day: bigint | number | string,
  nowSeconds: number,
): boolean => {
  const today = mapDay(rules, nowSeconds);
  return today !== null && BigInt(day) === BigInt(today.index);
};

export const isArmyCurrent = (
  store: Pick<NativeFactStore, "get" | "require">,
  gameId: number,
  explorerId: bigint,
  nowSeconds: number,
): boolean => {
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return true;
  const army = store.require("ArmyDay", { game_id: gameId, explorer_id: explorerId });
  return isCurrentExpeditionArmy(rules, army.day, nowSeconds);
};

/**
 * A structure's living field armies: troops left and, in a game with expeditions, allocated today. An army
 * from an earlier day is dead by rule: every command refuses it, and the contract destroys it before checking the army
 * cap when the realm next musters. So it never counts toward that cap or shows as the realm's army, even while its row
 * is still a fact. Today is judged at the execution floor, the time the next command will run at, unless a caller that
 * follows the clock passes the floor it read.
 */
export const liveHomeArmies = (
  store: Pick<NativeFactStore, "get" | "require" | "armiesAtHome" | "entityOccupancy">,
  structureId: number,
  gameId: number,
  floorSeconds?: number,
): NativeRows["ExplorerTroops"][] => {
  const armies = [...store.armiesAtHome(gameId, structureId)]
    .map((army) => currentArmy(store, army, floorSeconds))
    .filter((army) => army.troops.count > 0n);
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return armies;
  const floor = floorSeconds ?? getBlockTimestamp().currentDefaultTick;
  return armies.filter((army) => isArmyCurrent(store, gameId, army.explorer_id, floor));
};

export const spireEtherealView = (
  store: Pick<NativeFactStore, "get" | "require" | "armiesAtHome" | "entityOccupancy">,
  spire: { realm: NativeRows["Structure"]; targetDepth: EtherealLayer },
): { col: number; row: number } | null => {
  const { realm, targetDepth } = spire;
  const gameId = realm.game_id;
  const rules = readExpeditionRules(store, gameId);
  if (!rules) throw new Error("A spire lights only in an expedition game");
  if (targetDepth === DEEP_DEPTH && hasSharedDeep(store, gameId))
    return deepViewFor(store, gameId, realm.entity_id, rules.spacing);
  return (
    armyInLayer(store, realm, rules, targetDepth) ??
    realmPlaceInLayer(store, realm, targetDepth, getBlockTimestamp().currentBlockTimestamp)
  );
};

export const armyInLayer = (
  store: Pick<NativeFactStore, "get" | "require" | "armiesAtHome" | "entityOccupancy">,
  realm: NativeRows["Structure"],
  rules: ExpeditionRules,
  layer: 0 | EtherealLayer,
): ExpeditionTile | null => {
  for (const army of liveHomeArmies(store, Number(realm.entity_id), realm.game_id)) {
    const at = entityMapPosition(store, realm.game_id, army.explorer_id);
    if (expeditionDepth(rules, at) === layer) return { col: at.x, row: at.y };
  }
  return null;
};

export { entityHomeNamespace } from "./entity-home";

/** A player's expedition home is a realm: its armies muster each day, and other structures are only met on the way. */
export const isRealmCategory = (category: number): boolean => category === StructureType.Realm;

/** Frontier realms occupy no stored tile; their daily sites follow the expedition rules. */
export const isExpeditionRealm = (
  store: Pick<NativeFactStore, "get" | "require">,
  structure: NativeRows["Structure"],
): boolean => isRealmCategory(structure.base.category) && readExpeditionRules(store, structure.game_id) !== null;

export const structureEntryPosition = (
  store: Pick<NativeFactStore, "get" | "require" | "entityOccupancy">,
  structure: NativeRows["Structure"],
): { x: number; y: number } | null => {
  if (!isExpeditionRealm(store, structure)) return structureMapPosition(store, structure);
  const site = expeditionRealmEntrySite(
    readExpeditionRules(store, structure.game_id)!,
    entityHomeNamespace(structure.entity_id),
    getBlockTimestamp().currentBlockTimestamp,
  );
  return site && { x: site.col, y: site.row };
};

/** Frontier homes follow the calendar; every standing fixed structure occupies its tile. */
export const structureMapPosition = (
  store: Pick<NativeFactStore, "get" | "require" | "entityOccupancy">,
  structure: NativeRows["Structure"],
): { x: number; y: number; alt: boolean } | null => {
  if (isExpeditionRealm(store, structure)) {
    const site = expeditionRealmSite(
      readExpeditionRules(store, structure.game_id)!,
      entityHomeNamespace(structure.entity_id),
      getBlockTimestamp().currentBlockTimestamp,
    );
    return site ? { x: site.col, y: site.row, alt: false } : null;
  }
  return entityMapPosition(store, structure.game_id, structure.entity_id);
};

/** How many hexes the local view reads around its centre: its terrain disk's radius. */
export const LOCAL_VIEW_REACH = 2;

/**
 * The stable reference used to seed a realm's local terrain, independent of its daily map site. A Frontier realm's sits
 * off the map near the top of the tile key's range, far enough inside it that every hex the local view reads around it
 * is still a hex the store can key.
 */
export function structureLocalPosition(
  store: Pick<NativeFactStore, "get" | "require" | "entityOccupancy">,
  structure: NativeRows["Structure"],
): { x: number; y: number; alt: boolean } {
  if (isExpeditionRealm(store, structure)) {
    const edge = Number(MAX_U32) - LOCAL_VIEW_REACH;
    return { x: edge - structure.metadata.realm_id, y: edge, alt: false };
  }
  return entityMapPosition(store, structure.game_id, structure.entity_id);
}

/** Where a realm stands on today's surface region: the site the contract computes for (home region, day, depth 0). */
export const expeditionRealmSite = (
  rules: ExpeditionRules,
  regionId: number,
  nowSeconds: number,
  { layer, aspect }: { layer: 0 | EtherealLayer; aspect?: number } = { layer: 0 },
): { col: number; row: number } | null => {
  const day = mapDay(rules, nowSeconds);
  const region = layer === HOLLOW_DEPTH ? aspect : regionId;
  return day && region !== undefined ? realmSiteOnDay(rules, region, day.index, layer) : null;
};

export const realmPlaceInLayer = (
  store: Pick<NativeFactStore, "get">,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
  layer: 0 | EtherealLayer,
  nowSeconds: number,
): { col: number; row: number } | null => {
  const rules = readExpeditionRules(store, realm.game_id);
  const aspect = store.get("HomeAspect", { game_id: realm.game_id, home: realm.entity_id })?.aspect;
  return rules && expeditionRealmSite(rules, entityHomeNamespace(realm.entity_id), nowSeconds, { layer, aspect });
};

const expeditionRealmEntrySite = (
  rules: ExpeditionRules,
  regionId: number,
  nowSeconds: number,
): { col: number; row: number } | null =>
  expeditionRealmSite(rules, regionId, nowSeconds) ??
  (nowSeconds < rules.startMainAt ? realmSiteOnDay(rules, regionId, 0) : null);

const realmSiteOnDay = (
  rules: ExpeditionRules,
  regionId: number,
  day: number,
  layer: 0 | EtherealLayer = 0,
): { col: number; row: number } => {
  const half = Math.floor(rules.spacing / 2);
  return { col: (regionId - 1) * rules.spacing + half, row: (day * 4 + layer) * rules.spacing + half };
};

export const insideExpeditionRegion = (
  { spacing }: Pick<ExpeditionRules, "spacing">,
  origin: { col: number; row: number },
  destination: { col: number; row: number; alt: boolean },
): boolean =>
  !destination.alt &&
  Math.floor(origin.col / spacing) === Math.floor(destination.col / spacing) &&
  Math.floor(origin.row / spacing) === Math.floor(destination.row / spacing);

const climateOfDay = (climate: BiomeClimateConfig, number: number): BiomeClimateConfig => {
  const moved = (seed = 0) => (seed + number) % 2 ** 32;
  return {
    ...climate,
    elevation_seed: moved(climate.elevation_seed),
    moisture_seed: moved(climate.moisture_seed),
  };
};

const hasKindOfDay = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  rules: ExpeditionRules,
  hex: ExpeditionTile,
  dayNumber: number,
): boolean =>
  gameReleaseReached(store, gameId, nativeReleaseConstants.SURFACE_LAND_RELEASE) === true &&
  expeditionDepth(rules, { y: hex.row }) === 0 &&
  dayNumber >= nativeSurfaceLand.numbers.first_day;

const expeditionClimateAt = (
  store: Pick<NativeFactStore, "get" | "require">,
  gameId: number,
  hex: ExpeditionTile,
): BiomeClimateConfig | null => {
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return null;
  const number = Math.floor(rules.startMainAt / rules.dayUnitSeconds) + mapDayIndexOf(rules, hex.row);
  const climate = climateOfDay(store.require("SliceRules", { game_id: gameId }).biome_climate_config, number);
  if (!hasKindOfDay(store, gameId, rules, hex, number)) return climate;
  return { ...climate, day: { number, centre: expeditionCenter(rules, hex) } };
};

export const surfaceClimateAt = (
  store: Pick<NativeFactStore, "get" | "require">,
  gameId: number,
  hex: ExpeditionTile,
): BiomeClimateConfig | null => {
  const climate = expeditionClimateAt(store, gameId, hex);
  return climate?.day ? climate : null;
};

export const expeditionLandAt = (
  store: Pick<NativeFactStore, "get" | "require">,
  gameId: number,
  hex: { col: number; row: number; alt: boolean },
): BiomeType | null => {
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return null;
  const deep = sharedDeepRules(store, gameId);
  if (deep && isDeepTile(rules.spacing, deep, hex)) return BiomeType.Underground;
  if (hex.alt) return null;
  return Biome.getBiome(hex.col, hex.row, expeditionClimateAt(store, gameId, hex)!);
};

/** Whether an army stands where enter_depth takes it: on its realm's spire or beside it. */
export const isAtExpeditionSpire = (spire: { col: number; row: number }, coord: { x: number; y: number }): boolean =>
  (spire.col === coord.x && spire.row === coord.y) ||
  getNeighborHexes(spire.col, spire.row).some((hex) => hex.col === coord.x && hex.row === coord.y);

export type ExpeditionSpireView = {
  col: number;
  row: number;
  deepest: number;
  targetDepth: EtherealLayer;
  realm: NativeRows["Structure"];
};

function realmSpires(
  store: Pick<NativeFactStore, "get" | "require" | "requireOrAbsent">,
  realm: NativeRows["Structure"],
  nowSeconds: number,
): ExpeditionSpireView[] {
  const rules = isRealmCategory(realm.base.category) ? readExpeditionRules(store, realm.game_id) : null;
  if (!rules) return [];
  const deepest = reachableDepth(store, realm.game_id, realm.entity_id) ?? 0;
  const epoch = mapDay(rules, nowSeconds)?.index;
  if (epoch === undefined) return [];
  const foundSpire = (depth: number) => {
    const spire = store.get("ExpeditionSpire", {
      game_id: realm.game_id,
      structure_id: realm.entity_id,
      epoch,
      depth,
    });
    return spire?.location && { col: spire.location.x, row: spire.location.y };
  };
  const hollowSpire = () => (deepest > 0 ? realmPlaceInLayer(store, realm, HOLLOW_DEPTH, nowSeconds) : null);
  return ETHEREAL_LAYERS.flatMap((targetDepth) => {
    const at = targetDepth === DEEP_DEPTH ? hollowSpire() : foundSpire(targetDepth - 1);
    return at ? [{ ...at, deepest, targetDepth, realm }] : [];
  });
}

const homesWithSpireAt = (
  store: Pick<NativeFactStore, "get" | "inGame" | "spiresAt">,
  gameId: number,
  { col, row }: { col: number; row: number },
): bigint[] => {
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return [];
  if (expeditionDepth(rules, { y: row }) !== HOLLOW_DEPTH)
    return [...store.spiresAt(gameId, col, row)].map((spire) => spire.structure_id);
  const half = Math.floor(rules.spacing / 2);
  if (col % rules.spacing !== half || row % rules.spacing !== half) return [];
  const aspect = Math.floor(col / rules.spacing) + 1;
  return [...store.inGame("HomeAspect", gameId)].filter((home) => home.aspect === aspect).map(({ home }) => home);
};

export const expeditionSpireAt = (
  store: Pick<NativeFactStore, "get" | "require" | "requireOrAbsent" | "inGame" | "spiresAt">,
  gameId: number,
  at: { col: number; row: number },
  nowSeconds: number,
  viewer: ContractAddress | null,
): ExpeditionSpireView | undefined => {
  const lit = homesWithSpireAt(store, gameId, at).flatMap((home) => {
    const realm = store.get("Structure", { game_id: gameId, entity_id: home });
    return realm
      ? realmSpires(store, realm, nowSeconds).filter(({ col, row }) => col === at.col && row === at.row)
      : [];
  });
  return lit.find(({ realm }) => isViewerOwner(realm.owner, viewer)) ?? lit[0];
};

export const armyRealmSpire = (
  store: Pick<NativeFactStore, "get" | "require" | "requireOrAbsent" | "entityOccupancy">,
  gameId: number,
  explorerId: number | bigint,
  nowSeconds: number,
): ExpeditionSpireView | null => {
  const army = store.get("ExplorerTroops", { game_id: gameId, explorer_id: explorerId });
  const realm =
    army && army.troops.count > 0n ? store.get("Structure", { game_id: gameId, entity_id: army.owner }) : null;
  if (!realm) return null;
  const spires = realmSpires(store, realm, nowSeconds);
  const rules = readExpeditionRules(store, gameId);
  if (!rules) return null;
  const depth = expeditionDepth(rules, entityMapPosition(store, gameId, explorerId));
  return spires.find((spire) => spire.targetDepth === depth + 1) ?? null;
};

/** The army's own spire while it stands on or beside it. */
export const armyAtItsSpire = (
  store: Pick<NativeFactStore, "get" | "require" | "requireOrAbsent" | "entityOccupancy">,
  gameId: number,
  explorerId: number | bigint,
  nowSeconds: number,
): ExpeditionSpireView | null => {
  const spire = armyRealmSpire(store, gameId, explorerId, nowSeconds);
  const tile = spire && store.entityOccupancy(gameId, explorerId);
  return spire && tile && isAtExpeditionSpire(spire, { x: tile.col, y: tile.row }) ? spire : null;
};

/** Every current-day spire in the subscribed realms, from their canonical facts. */
export const expeditionSpires = (
  store: Pick<NativeFactStore, "get" | "require" | "requireOrAbsent" | "inGame">,
  gameId: number,
  nowSeconds: number,
): ExpeditionSpireView[] =>
  [...store.inGame("Structure", gameId)].flatMap((realm) => realmSpires(store, realm, nowSeconds));

export function isSupplyPost(
  store: Pick<NativeFactStore, "get">,
  site: NativeRows["ExpeditionSite"],
  home: bigint,
  timestamp: number,
): boolean {
  const rules = readExpeditionRules(store, site.game_id);
  if (!rules || site.alt || site.category !== StructureType.VeilBoss || site.clear?.home_id !== home) return false;
  return mapDayIndexOf(rules, site.row) === mapDay(rules, timestamp)?.index;
}
