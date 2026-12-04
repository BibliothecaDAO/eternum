export type BattleSide = Record<string, unknown> & { before: bigint; after: bigint };

export const battleSidesOf = (battle: Record<string, unknown>): { attacker: BattleSide; defender: BattleSide } => ({
  attacker: battleSideOf(battle.attacker),
  defender: battleSideOf(battle.defender),
});

const battleSideOf = (side: unknown): BattleSide => {
  if (typeof side !== "object" || side === null) throw new Error("Malformed battle side");
  const fields = side as Record<string, unknown>;
  if (fields.before === undefined || fields.before === null || fields.after === undefined || fields.after === null)
    throw new Error("Malformed battle side");
  return { ...fields, before: BigInt(String(fields.before)), after: BigInt(String(fields.after)) };
};
