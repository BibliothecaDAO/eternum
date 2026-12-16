import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import release from "../../../../contracts/l3/world-native/schema/release-definition.json";

/**
 * Makes a lab's offline store the game the client reads its rules from (a preset's rules, as game 1): what the world's
 * production classes ask of the game, such as the map's centre, before they place anything.
 */
export function installLabGameRules(store: NativeFactStore, centreShift = 0): void {
  const rules = {
    ...release.definition.rules,
    map_center_offset: release.definition.rules.map_center_offset - centreShift,
  };
  store.applyFacts([
    { model: "SliceRules", key: "2", value: { ...rules, game_id: 1 } },
    { model: "StaminaTierRules", key: "2", value: { ...release.definition.troops.stamina_tiers, game_id: 1 } },
    { model: "ArmySlotRules", key: "2", value: { ...release.definition.troops.army_slots, game_id: 1 } },
  ]);
  configManager.setActiveGame(1);
  configManager.setStore(store);
}
