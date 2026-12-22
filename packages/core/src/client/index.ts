export * from "./game-scope";
export * from "./herald-http";
export * from "./herald-session";
export * from "./known-fact";
export * from "./native-fact-store";
export { nativeModelDefinition } from "./native-models";
export * from "./submit";
export * from "./shard";
export * from "./story-participants";
export { type ActionOutcome, waitForConfirmedActionReceipt, waitForSettledActionReceipt } from "./transaction-outcome";
export { ACTION_ANSWER_WINDOW_MS, TransactionNoAnswerError } from "./transaction-answer";

export type {
  NativeRows,
  NativeKeys,
  NativeModelName,
  NativeStoryVariant,
} from "../../../../contracts/l3/world-native/schema/client.gen";
export {
  nativeResearchConstants,
  nativeOathConstants,
  nativeRuleConstants,
  nativeQuestConstants,
  nativeBaneConstants,
  nativeRaceConstants,
  nativeFragmentConstants,
  nativeStructureConstants,
} from "../../../../contracts/l3/world-native/schema/balance.gen";
export { previewRuinGuardBounds } from "../../../../contracts/l3/world-native/schema/site-previews.gen";

export type { GameClientSetup } from "./game-client";
export { assertReleaseReadable } from "./game-release";

export { hasSingleTilePosition } from "./native-occupancy";

export { entityMapPosition } from "../utils/tile";
export { safeInteger } from "../utils/safe-integer";

export { accountAspect, armyCombatRefusal, isAspectAlly, viewerAspects } from "../utils/army-opponents";
export { spendsFragments } from "../utils/mode-rules";
export { armyDrain, deepArmyLife, deepTroopsLife, type DeepArmyLife } from "../utils/deep-army-life";
export {
  homeAspect,
  isBesideDeepSite,
  deepSiteHolder,
  readDeepSite,
  readDeepSiteDefender,
  readDeepMap,
  type DeepMap,
  type DeepGarrison,
  type DeepSiteView,
} from "./views/deep-sites";
export {
  compareAspectMembers,
  gloryAmount,
  ownHeldGlory,
  raceFinishHeight,
  raceStage,
  raceStageHeight,
  rankRaceStandings,
  readGloryWonToday,
  readRaceBoard,
  RACE_MODELS,
  type RaceBoard,
  type RaceMemberRow,
} from "./views/race";
export {
  questBonusFrom,
  questBonusPercent,
  questBonusPercents,
  settledRealmBonus,
  visibleFragmentsBalance,
  type QuestBonusPercents,
  type QuestBonusSource,
} from "./views/quests";
export {
  activeDeepSitePayPerMinute,
  currentArmy,
  currentResourceWeight,
  deepAlliesGarrison,
  deepArmyPoison,
  deepOuterPoison,
  deepSiteFamily,
} from "../utils/deep";
export { gameReleaseReached } from "../utils/game-release";
export {
  deepAxialToTile,
  deepCenter,
  deepDayAt,
  deepGateRadius,
  deepGateTiles,
  deepLayout,
  deepMapRadius,
  deepMapSize,
  deepSiteCount,
  type DeepGeometryRules,
  deepViewFor,
  deepZoneAt,
  deepZoneBounds,
  isDeepTile,
  type DeepZone,
} from "../utils/deep-geometry";
export { questWeek } from "../utils/daily-quest";
export {
  readActiveTriumphs,
  TRIUMPH_MODELS,
  TRIUMPH_STAGES,
  triumphPercentsOf,
  type TriumphStage,
} from "./views/triumphs";
export { readAspectBaneDay, worldBanePercent, type BaneDay } from "./views/banes";

export { SITE_EFFECT_MODELS, readSiteEffects, readSiteReward } from "./views/site-effects";
export {
  BEST_VALUE_PACK,
  directShopTargetCents,
  isOnceOnlyShopPack,
  shopItemKindsFor,
  shopPacksOffered,
  ONCE_ONLY_SHOP_PACKS,
  packRetailCents,
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_CONTENTS,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
  type ShopItemKind,
  type ShopPackId,
} from "./views/shop";
export { GUARD_MODELS } from "../utils/army";
