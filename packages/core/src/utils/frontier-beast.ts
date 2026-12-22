import {
  beastModel,
  beastOf,
  siteBeastOf,
  type BeastFamily,
  type BeastModel,
  type BeastRow,
  type TroopType,
} from "@bibliothecadao/types";
import type { NativeFactStore } from "../client/native-fact-store";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import {
  expeditionDepth,
  hasSharedDeep,
  isGuardedSite,
  readExpeditionRules,
  siteKindOf,
  type SiteKind,
} from "./expeditions";

export type FrontierSpecies = BeastModel;
export interface FrontierBeast {
  beast: FrontierSpecies;
  name: string;
  scale: number;
}

type BeastSite = Pick<NativeRows["ExpeditionSite"], "game_id" | "entity_id" | "category">;

const SITE_FAMILY: Record<Exclude<SiteKind, "Beasts">, BeastFamily> = { Camp: "camp", Rift: "rift", Ruin: "ruin" };

function familyOf(category: number, guard: TroopType | undefined): BeastFamily | undefined {
  if (!isGuardedSite(category)) return undefined;
  const kind = siteKindOf(category);
  if (kind !== "Beasts") return SITE_FAMILY[kind];
  return guard && (guard === "Archer" ? "band" : "herd");
}

export const siteGuardKind = (
  store: Pick<NativeFactStore, "get">,
  site: Pick<BeastSite, "game_id" | "entity_id">,
): TroopType | undefined =>
  store.get("Guard", { game_id: site.game_id, structure_id: site.entity_id, slot: 0 })?.troops.category;

export const siteBeastFamily = (store: Pick<NativeFactStore, "get">, site: BeastSite): BeastFamily | undefined =>
  familyOf(site.category, siteGuardKind(store, site));

const identityOf = (beast: BeastRow): FrontierBeast => ({
  beast: beastModel(beast),
  name: beast.name,
  scale: beast.scale,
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
): FrontierBeast | undefined {
  if (store.get("ExpeditionSite", { game_id: gameId, entity_id: entityId })?.clear) return undefined;
  return readFrontierBeast(store, gameId, entityId);
}

export function siteFrontierBeast(
  store: Pick<NativeFactStore, "get">,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "category" | "row">,
  guard: TroopType | undefined,
): FrontierBeast | undefined {
  const family = familyOf(site.category, guard);
  if (!family) return undefined;
  const rules = readExpeditionRules(store, site.game_id);
  if (!rules) throw new Error("A Frontier site stands without expedition rules");
  const depth = expeditionDepth(rules, { y: site.row });
  return identityOf(siteBeastOf(family, depth, hasSharedDeep(store, site.game_id)));
}
