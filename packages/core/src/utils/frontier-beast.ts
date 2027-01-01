import {
  beastModel,
  beastOf,
  DEEP_SHADOW,
  RESOURCE_PRECISION_BIGINT,
  siteBeastOf,
  STRAGGLERS,
  VEIL_BOSSES,
  type BeastFamily,
  type BeastModel,
  StructureType,
  type TroopType,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeRingConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import {
  expeditionDepth,
  expeditionRing,
  hasSharedDeep,
  HOLLOW_DEPTH,
  mapDayIndexOf,
  isGuardedSite,
  VEIL_DEPTH,
  readExpeditionRules,
  siteKindOf,
  type SiteKind,
  type ExpeditionRules,
} from "./expeditions";
import { veilBossOfDay } from "./veil-boss";

export type FrontierSpecies = BeastModel;
export interface FrontierBeast {
  beast: FrontierSpecies;
  name: string;
}
export interface SiteBeast extends FrontierBeast {
  scale: number;
}

const FEWEST_TROOPS = 1_000;
const MOST_TROOPS = 30_000;
const SMALLEST_SCALE = 0.7;
export const LARGEST_BEAST_SCALE = 1.6;

export const beastScale = (troopsAtStart: bigint): number => {
  const troops = Number(troopsAtStart) / Number(RESOURCE_PRECISION_BIGINT);
  const counted = Math.min(MOST_TROOPS, Math.max(FEWEST_TROOPS, troops));
  const growth = Math.log(counted / FEWEST_TROOPS) / Math.log(MOST_TROOPS / FEWEST_TROOPS);
  return SMALLEST_SCALE * (LARGEST_BEAST_SCALE / SMALLEST_SCALE) ** growth;
};

type BeastSite = Pick<NativeRows["ExpeditionSite"], "game_id" | "entity_id" | "category">;

const SITE_FAMILY: Record<Exclude<SiteKind, "Beasts" | "VeilBoss" | "DeepShadow">, BeastFamily> = {
  Camp: "camp",
  Rift: "rift",
  Ruin: "ruin",
};

const holdsStragglers = (kind: SiteKind, depth: number): boolean => kind === "Beasts" && depth === HOLLOW_DEPTH;

function familyOf(category: number, guard: TroopType | undefined, depth: number): BeastFamily | undefined {
  if (!isGuardedSite(category)) return undefined;
  const kind = siteKindOf(category);
  if (kind === "VeilBoss" || kind === "DeepShadow" || holdsStragglers(kind, depth)) return undefined;
  if (kind !== "Beasts") return SITE_FAMILY[kind];
  return guard && (guard === "Archer" && depth !== VEIL_DEPTH ? "band" : "herd");
}

export const siteGuardKind = (
  store: Pick<NativeFactStore, "get">,
  site: Pick<BeastSite, "game_id" | "entity_id">,
): TroopType | undefined =>
  store.get("Guard", { game_id: site.game_id, structure_id: site.entity_id, slot: 0 })?.troops.category;

export const siteBeastFamily = (
  store: Pick<NativeFactStore, "get">,
  site: BeastSite,
  depth: number,
): BeastFamily | undefined => familyOf(site.category, siteGuardKind(store, site), depth);

const identityOf = (beast: { name: string; model: BeastModel }): FrontierBeast => ({
  beast: beastModel(beast),
  name: beast.name,
});

export const frontierBeast = (depth: number, family: BeastFamily = "ruin"): FrontierBeast =>
  identityOf(beastOf(family, depth));

export function readFrontierBeast(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  entityId: number,
): FrontierBeast | undefined {
  const site = store.get("ExpeditionSite", { game_id: gameId, entity_id: entityId });
  return site && siteFrontierBeast(store, site, siteGuardKind(store, site));
}

export function readStandingFrontierBeast(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  entityId: number,
): SiteBeast | undefined {
  const site = store.get("ExpeditionSite", { game_id: gameId, entity_id: entityId });
  return site && !site.clear ? siteBeastAtSize(store, site, siteGuardKind(store, site)) : undefined;
}

export const siteBeastAtSize = (
  store: Pick<NativeFactStore, "get">,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "category" | "col" | "row" | "initial_guard_count">,
  guard: TroopType | undefined,
): SiteBeast | undefined => {
  const beast = siteFrontierBeast(store, site, guard);
  return beast && { ...beast, scale: beastScale(site.initial_guard_count) };
};

export function siteFrontierBeast(
  store: Pick<NativeFactStore, "get">,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "category" | "col" | "row">,
  guard: TroopType | undefined,
): FrontierBeast | undefined {
  if (!isGuardedSite(site.category)) return undefined;
  const rules = readExpeditionRules(store, site.game_id);
  if (!rules) throw new Error("A Frontier site stands without expedition rules");
  if (site.category === StructureType.DeepShadow) return identityOf(DEEP_SHADOW);
  if (site.category === StructureType.VeilBoss) return identityOf(VEIL_BOSSES[veilBossAt(rules, site)]);
  const depth = expeditionDepth(rules, { y: site.row });
  if (holdsStragglers(siteKindOf(site.category), depth)) return guard && identityOf(STRAGGLERS[guard]);
  const family = familyOf(site.category, guard, depth);
  if (!family) return undefined;
  const gameHasDeep = hasSharedDeep(store, site.game_id);
  if (gameHasDeep && depth === VEIL_DEPTH) return identityOf(VEIL_BOSSES[veilBossAt(rules, site)]);
  return identityOf(
    siteBeastOf(family, depth, {
      gameHasDeep,
      ring: expeditionRing(rules, site),
    }),
  );
}

export interface StragglerWorth {
  shadowCut: number | undefined;
  sitesPerRelic: number;
}

export function readStragglerWorth(
  store: Pick<NativeFactStore, "get">,
  site: NativeRows["ExpeditionSite"],
): StragglerWorth | undefined {
  const rules = readExpeditionRules(store, site.game_id);
  if (!rules || !holdsStragglers(siteKindOf(site.category), expeditionDepth(rules, { y: site.row }))) return undefined;
  const shadow = store.get("DeepShadow", {
    game_id: site.game_id,
    aspect: Math.floor(site.col / rules.spacing) + 1,
    day: BigInt(mapDayIndexOf(rules, site.row)),
  });
  return {
    shadowCut: shadow && !shadow.beaten ? shadowCutOf(site) : undefined,
    sitesPerRelic: nativeRingConstants.STRAGGLERS_PER_RELIC,
  };
}

const shadowCutOf = ({ initial_guard_count }: Pick<NativeRows["ExpeditionSite"], "initial_guard_count">): number =>
  Math.floor(
    (Number(initial_guard_count / RESOURCE_PRECISION_BIGINT) * nativeRingConstants.DEEP_SHADOW_STRAGGLER_PERCENT) / 100,
  );

export const veilBossAt = (rules: ExpeditionRules, site: { col: number; row: number }) =>
  veilBossOfDay(rules.seed, Math.floor(site.col / rules.spacing) + 1, mapDayIndexOf(rules, site.row));
