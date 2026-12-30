import { sharedWords } from "../words";

type FightVerdict = "victory" | "army-lost" | "guard-holds";
export const VERDICT_WORDS: Record<FightVerdict, string> = {
  get victory() {
    return sharedWords.victory;
  },
  get "army-lost"() {
    return sharedWords.armyLost;
  },
  get "guard-holds"() {
    return sharedWords.guardHolds;
  },
};
/** One exchange: a lost army takes precedence, then a cleared guard, then a standing guard. */
export const fightVerdict = (after: { army: number | bigint; guard: number | bigint }): FightVerdict =>
  BigInt(after.army) === 0n ? "army-lost" : BigInt(after.guard) === 0n ? "victory" : "guard-holds";
