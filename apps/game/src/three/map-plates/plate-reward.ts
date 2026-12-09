import {
  configManager,
  divideByPrecision,
  getBlockTimestamp,
  readResourceManager,
  siteHoldsOath,
} from "@bibliothecadao/eternum";
import { readSiteReward, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  formatCount,
  FRAGMENT,
  FRAGMENTS,
  resourceName,
  ResourcesIds,
  RIFT_MINE_KIND,
  StructureType,
} from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";
import { relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";
import { ruinRelicState } from "@/ui/features/frontier/relics/ruin-relic-choice";

import type { StructureInfo } from "../types";
import type { PlateReward } from "./map-plate-model";

type RewardSource = Pick<StructureInfo, "entityId" | "structureType" | "mineKind">;

/** What a Blitz Essence Rift (Essence) and a camp (Labor) hold, and change hands with; none for anything else. */
const heldResource = (structure: Pick<StructureInfo, "structureType" | "mineKind">): ResourcesIds | undefined => {
  if (structure.structureType === StructureType.Mine && structure.mineKind === RIFT_MINE_KIND)
    return ResourcesIds.Essence;
  if (structure.structureType === StructureType.Camp) return ResourcesIds.Labor;
  return undefined;
};

/** A place whose holding grows by the second, so its plate is said again each second. */
export const holdsGrowingReward = (structure: Pick<StructureInfo, "structureType" | "mineKind">): boolean =>
  heldResource(structure) !== undefined;

/**
 * What taking a camp or a rift still gives, as its tile card says, read from the game's facts as they stand: a Frontier
 * site's payout home until it is cleared (it pays once); in Blitz, what a rift or a camp holds (it changes hands with
 * it): a rift's Essence, a camp's Labor. Nothing for anything else.
 */
export const readPlateReward = (store: NativeFactStore, structure: RewardSource): PlateReward | undefined => {
  const site = store.get("ExpeditionSite", { game_id: configManager.getActiveGameId(), entity_id: structure.entityId });
  if (site) return readFrontierSiteReward(store, site);
  const resource = heldResource(structure);
  if (resource === undefined) return undefined;
  const held = readResourceManager(store, structure.entityId).balanceWithProduction(
    getBlockTimestamp().currentDefaultTick,
    resource,
  );
  return held
    ? { amount: divideByPrecision(held.balance), unit: resourceName(resource, configManager.isFrontier()) }
    : undefined;
};

const readFrontierSiteReward = (
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
): PlateReward | undefined => {
  if (site.clear !== null) return undefined;
  if (site.category === StructureType.Ruin) return readRuinReward(store, site);
  const payout = readSiteReward(store, site).known?.reward;
  if (payout) {
    return {
      amount: divideByPrecision(Number(payout.amount)),
      unit: resourceName(payout.resourceType, configManager.isFrontier()),
    };
  }
  return siteHoldsOath(store, site) ? { label: words.siteOath.label } : undefined;
};

const readRuinReward = (
  store: NativeFactStore,
  site: Pick<NativeRows["ExpeditionSite"], "game_id" | "entity_id" | "category">,
): PlateReward | undefined => {
  const ruin = ruinRelicState(store, site, null, 0);
  if (ruin.kind === "cache") return { label: formatCount(ruin.fragments, FRAGMENT, FRAGMENTS) };
  if (ruin.kind === "unknown" && ruin.relic) return { label: relicRankedName(ruin.relic) };
  return undefined;
};
