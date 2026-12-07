import { nativeQuestConstants, nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { CONTRACT } from "./contract-constants";

/** @public */
export enum RealmLevels {
  Settlement,
  City,
  Kingdom,
  Empire,
}

export enum RealmLevelNames {
  Settlement = "Settlement",
  City = "City",
  Kingdom = "Kingdom",
  Empire = "Empire",
}

const catchesUp = (level: number): boolean => level < nativeRuleConstants.CATCH_UP_LIMIT;

export const castleLaborScale = (level: number): number =>
  CONTRACT.castleLaborStep ** Math.max(level, nativeRuleConstants.CATCH_UP_LIMIT);

export const questRewardPercent = (level: number, bonusPercent: number): number =>
  (100 + bonusPercent + (catchesUp(level) ? nativeQuestConstants.CATCH_UP_PERCENT : 0)) *
  CONTRACT.questLevelStep ** level;
