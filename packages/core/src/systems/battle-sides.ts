export type BattleSide = Record<string, unknown> & { before: bigint; after: bigint };

export const battleSidesOf = (battle: Record<string, unknown>): { attacker: BattleSide; defender: BattleSide } => ({
  attacker: battleSideOf(battle.attacker),
  defender: battleSideOf(battle.defender),
});

interface FightSides {
  army: BattleSide;
  guard: BattleSide;
  guardId: unknown;
}

export const isAmbush = (battle: Record<string, unknown>): boolean => {
  const player = (battle.attacker as Record<string, unknown> | undefined)?.player;
  return player !== undefined && player !== null && BigInt(String(player)) === 0n;
};

export const fightSidesOf = (battle: Record<string, unknown>): FightSides => {
  const { attacker, defender } = battleSidesOf(battle);
  return isAmbush(battle)
    ? { army: defender, guard: attacker, guardId: battle.attacker_id }
    : { army: attacker, guard: defender, guardId: battle.defender_id };
};

const battleSideOf = (side: unknown): BattleSide => {
  if (typeof side !== "object" || side === null) throw new Error("Malformed battle side");
  const fields = side as Record<string, unknown>;
  if (fields.before === undefined || fields.before === null || fields.after === undefined || fields.after === null)
    throw new Error("Malformed battle side");
  return { ...fields, before: BigInt(String(fields.before)), after: BigInt(String(fields.after)) };
};
