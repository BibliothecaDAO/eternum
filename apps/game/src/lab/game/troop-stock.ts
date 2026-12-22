import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION_BIGINT, ResourcesIds } from "@bibliothecadao/types";

import { wire, type LabFact } from "@/testing/frontier/facts";

export const troopStock = (
  store: NativeFactStore,
  realm: number | bigint,
  troops: ResourcesIds.Archer | ResourcesIds.Paladin,
  amount: bigint,
): LabFact[] => {
  const recipe = { game_id: 1, resource_type: troops };
  const balance = { game_id: 1, entity_id: realm, resource_type: troops };
  const knights = store.require("ProductionRecipe", { game_id: 1, resource_type: ResourcesIds.Knight });
  return [
    {
      model: "ProductionRecipe",
      key: store.wireKeyOf("ProductionRecipe", recipe) ?? `1:${troops}`,
      value: wire({ ...knights, ...recipe }),
    },
    {
      model: "ResourceBalance",
      key: store.wireKeyOf("ResourceBalance", balance) ?? `1:${realm}:${troops}`,
      value: wire({ ...balance, balance: amount * RESOURCE_PRECISION_BIGINT }),
    },
  ];
};
