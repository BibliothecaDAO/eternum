import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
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

export const CATCH_UP_LEVEL: number = nativeRuleConstants.CATCH_UP_LIMIT;

export const catchesUp = (level: number): boolean => level < CATCH_UP_LEVEL;

export const castleLaborScale = (level: number): number => CONTRACT.castleLaborStep ** Math.max(level, CATCH_UP_LEVEL);

export const questRewardPercent = (level: number, bonusPercent: number): number =>
  (100 + bonusPercent) * CONTRACT.questLevelStep ** Math.max(level, CATCH_UP_LEVEL);
