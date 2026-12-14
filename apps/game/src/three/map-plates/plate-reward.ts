import { configManager, divideByPrecision, siteHoldsOath } from "@bibliothecadao/eternum";
import { readSiteReward, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { sharedWords, formatCount, resourceName, StructureType } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";
import { relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";
import { ruinRelicState } from "@/ui/features/frontier/relics/ruin-relic-choice";

import type { StructureInfo } from "../types";
import type { PlateReward } from "./map-plate-model";

export const readPlateReward = (
  store: NativeFactStore,
  structure: Pick<StructureInfo, "entityId">,
): PlateReward | undefined => {
  const site = store.get("ExpeditionSite", { game_id: configManager.getActiveGameId(), entity_id: structure.entityId });
  return site && readFrontierSiteReward(store, site);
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
  if (ruin.kind === "cache") return { label: formatCount(ruin.fragments, sharedWords.fragments) };
  if (ruin.kind === "unknown" && ruin.relic) return { label: relicRankedName(ruin.relic) };
  return undefined;
};
