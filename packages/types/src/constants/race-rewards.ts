import { RESOURCE_PRECISION_BIGINT } from "./utils";

export interface RaceHolding {
  home: bigint;
  held: bigint;
}

export interface RaceReward {
  home: bigint;
  amount: bigint;
}

export const sharesRaceReward = (held: bigint): boolean => held >= RESOURCE_PRECISION_BIGINT;

export const raceFundingCents = (members: readonly RaceHolding[], poolCents: number): number => {
  const held = members.filter((member) => sharesRaceReward(member.held)).reduce((sum, m) => sum + m.held, 0n);
  return Math.min(poolCents, Number(held / RESOURCE_PRECISION_BIGINT));
};

export function raceRewards(members: readonly RaceHolding[], pool: bigint): { total: bigint; rewards: RaceReward[] } {
  assertHoldings(members, pool);
  const sharing = members.filter((member) => sharesRaceReward(member.held));
  const held = sharing.reduce((sum, member) => sum + member.held, 0n);
  const rewards = sharing
    .map((member) => ({ home: member.home, amount: (pool * member.held) / held }))
    .filter((reward) => reward.amount > 0n)
    .sort((a, b) => (a.home < b.home ? -1 : 1));
  return { total: rewards.reduce((sum, reward) => sum + reward.amount, 0n), rewards };
}

function assertHoldings(members: readonly RaceHolding[], pool: bigint) {
  if (pool < 0n) throw new Error("race_pool_invalid");
  if (new Set(members.map((member) => member.home)).size !== members.length) throw new Error("race_member_duplicated");
  for (const member of members) if (member.home <= 0n || member.held < 0n) throw new Error("race_member_invalid");
}
