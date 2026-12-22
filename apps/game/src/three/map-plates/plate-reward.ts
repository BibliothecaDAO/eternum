import { configManager, divideByPrecision, siteHoldsOath } from "@bibliothecadao/eternum";
import { readSiteReward, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { resourceName } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";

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
  const payout = readSiteReward(store, site).known?.reward;
  if (payout) {
    return {
      amount: divideByPrecision(Number(payout.amount)),
      unit: resourceName(payout.resourceType, configManager.isFrontier()),
    };
  }
  return siteHoldsOath(store, site) ? { label: words.siteOath.label } : undefined;
};
