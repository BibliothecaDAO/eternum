import { nativeIdentifiers } from "../../../../contracts/l3/world-native/schema/client.gen";
import { RESOURCE_PRECISION_BIGINT } from "./utils";

const LORDS = 10n ** 18n;

export const RACE_POOL_LORDS = {
  glory: 100_000n * LORDS,
  progress: 100_000n * LORDS,
  winnersBonus: 50_000n * LORDS,
} as const;

const FIRST_THREE_POOL_RELEASE = 52;

export const RACE_TERM_MODELS = ["RaceResult", "GameRelease"] as const;
const FUNDED_POOL_MODELS = ["HomeAspect", "RaceMember", "GlorySpent"] as const;
export const THREE_POOL_MODELS = ["HomeAspect", "RaceMember", "Achievement"] as const;

export type RaceModel =
  | (typeof RACE_TERM_MODELS)[number]
  | (typeof FUNDED_POOL_MODELS)[number]
  | (typeof THREE_POOL_MODELS)[number];

type RaceRow = Record<string, unknown>;

export interface RaceRows {
  of: (model: RaceModel) => readonly RaceRow[];
  uint: (value: unknown, bits: number) => bigint;
}

export interface RaceTerms {
  sharesThreePools: boolean;
  winner: bigint | null;
}

export type PrizePoolName = keyof typeof RACE_POOL_LORDS;
type RacePoolName = "funded" | PrizePoolName;

interface RaceHolding {
  home: bigint;
  held: bigint;
}

export interface RacePool<Name extends RacePoolName = RacePoolName> {
  name: Name;
  holdings: readonly RaceHolding[];
}

export interface RaceReward {
  home: bigint;
  amount: bigint;
}

export function raceTermsOf({ of, uint }: RaceRows): RaceTerms {
  const [release] = of("GameRelease");
  if (!release) throw new Error("race_release_missing");
  const winner = of("RaceResult")[0]?.winner ?? null;
  return {
    sharesThreePools: uint(release.created_release_id, 32) >= FIRST_THREE_POOL_RELEASE,
    winner: winner === null ? null : uint(winner, 8),
  };
}

export const raceMemberModels = ({ sharesThreePools }: RaceTerms) =>
  sharesThreePools ? THREE_POOL_MODELS : FUNDED_POOL_MODELS;

export const racePoolsOf = (terms: RaceTerms, rows: RaceRows): RacePool[] =>
  terms.sharesThreePools ? threePools(terms, rows) : [fundedPool(rows)];

export const poolsSharedBy = (home: bigint, pools: readonly RacePool[]): RacePoolName[] =>
  pools.filter(({ holdings }) => holdings.some((holding) => holding.home === home)).map(({ name }) => name);

export interface PrizePoolStanding {
  name: PrizePoolName;
  lords: bigint;
  share: bigint | null;
}

export function prizePoolStandings(home: bigint | null, winner: bigint | null, rows: RaceRows): PrizePoolStanding[] {
  const pools = threePools({ winner }, rows);
  return pools.map((pool) => {
    const lords = RACE_POOL_LORDS[pool.name];
    const share = poolRewards(pool, lords).find((reward) => reward.home === home)?.amount ?? null;
    return { name: pool.name, lords, share };
  });
}

export function raceRewards(pools: readonly RacePool[], funded: bigint): { total: bigint; rewards: RaceReward[] } {
  if (funded < 0n) throw new Error("race_pool_invalid");
  const amounts = new Map<bigint, bigint>();
  for (const { home, amount } of pools.flatMap((pool) => poolRewards(pool, lordsOf(pool, funded))))
    amounts.set(home, (amounts.get(home) ?? 0n) + amount);
  const rewards = [...amounts]
    .map(([home, amount]) => ({ home, amount }))
    .filter((reward) => reward.amount > 0n)
    .sort((a, b) => (a.home < b.home ? -1 : 1));
  return { total: rewards.reduce((sum, reward) => sum + reward.amount, 0n), rewards };
}

function fundedPool(rows: RaceRows): RacePool {
  const won = amountsByHome(rows, "RaceMember", "glory");
  const spent = amountsByHome(rows, "GlorySpent", "spent");
  const held = (home: bigint) => (won.get(home) ?? 0n) - (spent.get(home) ?? 0n);
  return poolOf("funded", homesOf(rows), held, RESOURCE_PRECISION_BIGINT);
}

function threePools({ winner }: Pick<RaceTerms, "winner">, rows: RaceRows): RacePool<PrizePoolName>[] {
  const homes = homesOf(rows);
  const slayers = veilBossSlayers(rows);
  const glory = amountsByHome(rows, "RaceMember", "glory");
  const progress = amountsByHome(rows, "RaceMember", "contribution");
  const winners = homes.filter(({ aspect }) => aspect === winner);
  return [
    poolOf("glory", homes, (home) => (slayers.has(home) ? (glory.get(home) ?? 0n) : 0n)),
    poolOf("progress", homes, (home) => progress.get(home) ?? 0n),
    poolOf("winnersBonus", winners, (home) => progress.get(home) ?? 0n),
  ];
}

function poolOf<Name extends RacePoolName>(
  name: Name,
  homes: readonly { home: bigint }[],
  heldBy: (home: bigint) => bigint,
  leastHeld = 1n,
): RacePool<Name> {
  const holdings = homes.map(({ home }) => ({ home, held: heldBy(home) }));
  if (new Set(homes.map(({ home }) => home)).size !== homes.length) throw new Error("race_member_duplicated");
  if (holdings.some(({ home, held }) => home <= 0n || held < 0n)) throw new Error("race_member_invalid");
  return { name, holdings: holdings.filter(({ held }) => held >= leastHeld) };
}

const homesOf = ({ of, uint }: RaceRows) =>
  of("HomeAspect").map((row) => ({ home: uint(row.home, 64), aspect: uint(row.aspect, 8) }));

const amountsByHome = ({ of, uint }: RaceRows, model: "RaceMember" | "GlorySpent", field: string) =>
  new Map(of(model).map((row) => [uint(row.entity_id, 64), uint(row[field], 128)]));

const veilBossSlayers = ({ of, uint }: RaceRows) =>
  new Set(
    of("Achievement")
      .filter((row) => uint(row.achievement, 8) === BigInt(nativeIdentifiers.achievement.SLAYER))
      .filter((row) => uint(row.count, 128) > 0n)
      .map((row) => uint(row.entity_id, 64)),
  );

const lordsOf = ({ name }: RacePool, funded: bigint) => (name === "funded" ? funded : RACE_POOL_LORDS[name]);

function poolRewards({ holdings }: RacePool, lords: bigint): RaceReward[] {
  if (holdings.length === 0) return emptyPoolRewards();
  const held = holdings.reduce((sum, holding) => sum + holding.held, 0n);
  return holdings.map((holding) => ({ home: holding.home, amount: (lords * holding.held) / held }));
}

const emptyPoolRewards = (): RaceReward[] => [];
