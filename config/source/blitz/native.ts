import type { NativePreset } from "../common/native-preset";
import { nativeRuleConstants as rule } from "../../../contracts/l3/world-native/schema/balance.gen";
import { realmResourcePool } from "../common/native-data";
import { arenaModeRules, arenaCommandMask } from "../common/native-commands";

export const blitzPreset: NativePreset = {
  orderAspects: [],
  deep: null,
  pointsToWin: 5_000,
  race: null,
  glory: null,
  dailyQuest: null,
  boons: null,
  startingTroops: ["Paladin"],
  realmResources: realmResourcePool,
  bridgeResources: [],
  id: 2,
  gameType: "blitz",
  environmentGameType: "blitz",
  modeRules: arenaModeRules,
  entryRule: rule.ENTRY_ROSTER,
  commandMask: arenaCommandMask,
  spacing: 6,
  dayUnitSeconds: 0,
  relicSecondsPerRank: 1800,
  labor: null,
  chests: null,
  board: null,
  researchRules: null,
  natureGains: null,
  placeRules: null,
  petRules: null,
  fishRules: null,
  depths: [],
};
