import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { wire } from "@/testing/frontier/facts";

export function seasonOneResearchPrices(store: NativeFactStore) {
  return frontierSeasonOnePreset.research.map(({ row, tier, essenceCost, laborCost }) => ({
    model: "ResearchPrice",
    key: store.wireKeyOf("ResearchPrice", { game_id: 1, row, tier }) ?? `0x751${row.toString(16)}${tier}`,
    value: wire({
      game_id: 1,
      row,
      tier,
      essence: BigInt(essenceCost) * RESOURCE_PRECISION_BIGINT,
      labor: BigInt(laborCost) * RESOURCE_PRECISION_BIGINT,
    }),
  }));
}
