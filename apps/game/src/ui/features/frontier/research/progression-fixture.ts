import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { researchRow } from "@bibliothecadao/eternum";
import { frontierSeasonOnePreset as preset } from "../../../../../../../config/source/frontier/season-one";

import { nativeResearchConstants as research, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";

import { frontierBaseConfig } from "../../../../../../../config/source/frontier/base";
import { RealmLevels, RESOURCE_PRECISION_BIGINT, ResourcesIds, TroopType } from "@bibliothecadao/types";
import type { TroopFigures } from "@/ui/design-system/kit/words";
import type { ArmyView } from "../army/army-detail";
import type { RealmResearchFacts } from "./research-tree";

const RULES = {
  first_essence: preset.researchRules.firstEssence.map((amount) => BigInt(amount) * RESOURCE_PRECISION_BIGINT),
  rows: preset.researchRules.rows.map(({ row, opensAt, lastLevel, ladder }) => ({
    row,
    opens_at: opensAt,
    last_level: lastLevel,
    ladder,
  })),
};

const realmOn = (
  castleLevel: number,
  essence: number,
  levels: Readonly<Record<number, number>>,
  raisedTroop: TroopType | null = null,
): RealmResearchFacts => ({
  castleLevel,
  essence,
  level: (row) => levels[row] ?? 0,
  rule: (row) => researchRow(RULES, frontierBaseConfig.buildings!.buildingFixedCostScalePercent!, row),
  board: {
    storageStepBps: preset.board.storageStepBps,
    supportBps: preset.natureGains[0]!.gainBps,
    outputStepBps: preset.board.outputStepBps,
    rationStep: preset.board.rationStep,
    wheatPerTroop: Number(frontierBaseConfig.resources!.productionBySimpleRecipe![ResourcesIds.Knight]![0]!.amount),
    troopsPerMinute: preset.balance.resources.productionByComplexRecipeOutputs[ResourcesIds.Knight] * 60,
    staminaBar: preset.balance.troop.stamina.staminaKnightMax,
    doctrineStepBps: preset.researchRules.doctrineStepBps,
    homecomingStepBps: preset.researchRules.homecomingStepBps,
  },
  raisedTroop,
});

export const EARLY_REALM = realmOn(RealmLevels.Settlement, 300, {});

export const MID_REALM = realmOn(RealmLevels.City, 18_250, {
  [research.FIELDS_RESEARCH]: 1,
  [research.TOOLS_RESEARCH]: 1,
  [research.LORE_RESEARCH]: research.LORE_SHRINES,
});

export const COMPLETE_ROWS_REALM = realmOn(RealmLevels.Empire, 100_000, {
  [research.FIELDS_RESEARCH]: 6,
  [research.CONSCRIPTION_RESEARCH]: 4,
  [research.LORE_RESEARCH]: research.LORE_SPIRES,
  [research.OATH_SLOTS_RESEARCH]: 2,
  [research.STAMINA_RESEARCH]: 6,
  [research.RATIONS_RESEARCH]: 19,
});

export const PRESET_TROOP_FIGURES: TroopFigures = {
  archerCut: 100 - nativeRuleConstants.FRONTIER_ARCHER_DAMAGE_PERCENT,
  scoutCut: 100 - nativeRuleConstants.FRONTIER_SCOUT_DAMAGE_PERCENT,
  scoutReveal: nativeRuleConstants.SCOUT_EXPLORE_STAMINA,
  baseReveal: frontierBaseConfig.troop!.stamina!.staminaExploreStaminaCost!,
  attackStamina: frontierBaseConfig.troop!.stamina!.staminaAttackReq!,
};

export const VETERAN_ARMY: ArmyView = {
  art: troopTypeMeaning(TroopType.Knight),
  troops: 1_240,
  category: TroopType.Knight,
  figures: PRESET_TROOP_FIGURES,
  stamina: { current: 96, max: 120, perExplore: 20 },
  secondsToFull: 2 * 3_600,
};
