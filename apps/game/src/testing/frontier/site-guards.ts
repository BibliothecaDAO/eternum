import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";

export const RING_GUARDS = release.definition.settlement.rings.guards.flatMap((layer, depth) =>
  layer.map(({ troops }, ring) => ({ depth, ring: ring + 1, troops })),
);

export const guardSiteWith = (
  store: NativeFactStore,
  held: Partial<Pick<NativeRows["Guard"]["troops"], "category" | "count">>,
) => {
  const guard = store.require("Guard", { game_id: 1, structure_id: SITE, slot: 0 });
  store.applyFacts([{ model: "Guard", key: "0x73", value: { ...guard, troops: { ...guard.troops, ...held } } }]);
};
