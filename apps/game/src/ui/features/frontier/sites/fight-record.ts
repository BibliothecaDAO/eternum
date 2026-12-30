import { fightSidesOf, type BattleSide } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

/** One side's whole troops before and after a battle. */
type TroopsChange = { before: number; after: number };

interface FightRecord {
  army: TroopsChange;
  guard: TroopsChange;
}

export const battleRecordOf = (payload: Record<string, unknown>): FightRecord => {
  const { army, guard } = fightSidesOf(payload);
  return { army: troopsOf(army), guard: troopsOf(guard) };
};

/** One side's whole troops before and after the battle, as its story carries them in game precision. */
const troopsOf = (side: BattleSide): TroopsChange => ({
  before: Number(side.before / RESOURCE_PRECISION_BIGINT),
  after: Number(side.after / RESOURCE_PRECISION_BIGINT),
});
