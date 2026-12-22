import { RESOURCE_PRECISION_BIGINT } from "./utils";

const LORDS = 10n ** 18n;

export const RACE_POOL_LORDS = {
  glory: 100_000n * LORDS,
  progress: 100_000n * LORDS,
  winnersBonus: 50_000n * LORDS,
} as const;

export const FIRST_THREE_POOL_RELEASE = 52;

export interface RaceHolding {
  home: bigint;
  held: bigint;
}

export interface RacePool {
  lords: bigint;
  holdings: readonly RaceHolding[];
}

export interface RaceReward {
  home: bigint;
  amount: bigint;
}

export const sharesRaceReward = (held: bigint): boolean => held >= RESOURCE_PRECISION_BIGINT;

export function raceRewards(pools: readonly RacePool[]): { total: bigint; rewards: RaceReward[] } {
  const amounts = new Map<bigint, bigint>();
  for (const { home, amount } of pools.flatMap(poolRewards)) amounts.set(home, (amounts.get(home) ?? 0n) + amount);
  const rewards = [...amounts]
    .map(([home, amount]) => ({ home, amount }))
    .filter((reward) => reward.amount > 0n)
    .sort((a, b) => (a.home < b.home ? -1 : 1));
  return { total: rewards.reduce((sum, reward) => sum + reward.amount, 0n), rewards };
}

function poolRewards({ lords, holdings }: RacePool): RaceReward[] {
  assertPool(lords, holdings);
  const held = holdings.reduce((sum, holding) => sum + holding.held, 0n);
  if (held === 0n) return emptyPoolRewards();
  return holdings.map((holding) => ({ home: holding.home, amount: (lords * holding.held) / held }));
}

const emptyPoolRewards = (): RaceReward[] => [];

function assertPool(lords: bigint, holdings: readonly RaceHolding[]) {
  if (lords < 0n) throw new Error("race_pool_invalid");
  if (new Set(holdings.map(({ home }) => home)).size !== holdings.length) throw new Error("race_member_duplicated");
  for (const { home, held } of holdings) if (home <= 0n || held < 0n) throw new Error("race_member_invalid");
}
