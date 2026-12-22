import {
  FIRST_THREE_POOL_RELEASE,
  RACE_POOL_LORDS,
  raceRewards,
  sharesRaceReward,
  type RaceHolding,
  type RacePool,
  type RaceReward,
} from "@bibliothecadao/types";
import { nativeAchievementConstants } from "../../../contracts/l3/world-native/schema/balance.gen";
import type { ShardConnection } from "./shard-rpc";
import { optionalRow, readConfirmedSnapshot, singleRow, snapshotUint, type ConfirmedSnapshot } from "./shard-snapshot";

const RESULT_MODELS = ["RaceResult", "GameRelease"] as const;
const FUNDED_POOL_MODELS = ["HomeAspect", "RaceMember", "GlorySpent", "Structure"] as const;
const THREE_POOL_MODELS = ["HomeAspect", "RaceMember", "Achievement", "Structure"] as const;

type MemberModel = (typeof FUNDED_POOL_MODELS | typeof THREE_POOL_MODELS)[number];

export interface OwedRaceReward extends RaceReward {
  owner: string;
}

export interface FinishedRace {
  total: bigint;
  rewards: OwedRaceReward[];
}

export interface RaceHoldings {
  pools: (Omit<RacePool, "lords"> & { lords: bigint | "funded" })[];
  owners: ReadonlyMap<bigint, bigint>;
}

export async function readRaceHoldings(
  connection: ShardConnection,
  heraldUrl: string,
  gameId: number,
  network: typeof fetch = fetch,
): Promise<RaceHoldings | null> {
  const race = await readConfirmedSnapshot(connection, heraldUrl, gameId, RESULT_MODELS, network);
  const result = optionalRow(race, "RaceResult");
  if (!result) return null;
  const sharesThreePools =
    snapshotUint(singleRow(race, "GameRelease").created_release_id, 32) >= FIRST_THREE_POOL_RELEASE;
  const models = sharesThreePools ? THREE_POOL_MODELS : FUNDED_POOL_MODELS;
  const members = await readConfirmedSnapshot(connection, heraldUrl, gameId, models, network, { aspectMembers: true });
  if (members.confirmed_block < race.confirmed_block) return null;
  const pools = sharesThreePools ? threePools(members, winningAspect(result)) : [fundedPool(members)];
  return { pools, owners: homeOwners(members) };
}

export function owedRace(holdings: RaceHoldings, funded: bigint): FinishedRace {
  const pools = holdings.pools.map((pool) => ({ ...pool, lords: pool.lords === "funded" ? funded : pool.lords }));
  const { total, rewards } = raceRewards(pools);
  return { total, rewards: rewards.map((reward) => ({ ...reward, owner: ownerOf(holdings.owners, reward.home) })) };
}

function fundedPool(members: ConfirmedSnapshot): RaceHoldings["pools"][number] {
  const won = homeAmounts(members, "RaceMember", "glory");
  const spent = homeAmounts(members, "GlorySpent", "spent");
  const held = memberHoldings(members, (home) => (won.get(home) ?? 0n) - (spent.get(home) ?? 0n));
  return { lords: "funded", holdings: held.filter((holding) => sharesRaceReward(holding.held)) };
}

function threePools(members: ConfirmedSnapshot, winner: bigint | null): RacePool[] {
  const glory = homeAmounts(members, "RaceMember", "glory");
  const progress = homeAmounts(members, "RaceMember", "contribution");
  const slayers = veilBossSlayers(members);
  const aspects = homeAspects(members);
  const byProgress = memberHoldings(members, (home) => progress.get(home) ?? 0n);
  return [
    {
      lords: RACE_POOL_LORDS.glory,
      holdings: memberHoldings(members, (home) => (slayers.has(home) ? (glory.get(home) ?? 0n) : 0n)),
    },
    { lords: RACE_POOL_LORDS.progress, holdings: byProgress },
    {
      lords: RACE_POOL_LORDS.winnersBonus,
      holdings: byProgress.filter(({ home }) => winner !== null && aspects.get(home) === winner),
    },
  ];
}

const winningAspect = ({ winner }: Record<string, unknown>) => (winner === null ? null : snapshotUint(winner, 8));

const memberHoldings = (members: ConfirmedSnapshot, heldBy: (home: bigint) => bigint): RaceHolding[] =>
  [...homeAspects(members).keys()].map((home) => ({ home, held: heldBy(home) }));

const homeAspects = (members: ConfirmedSnapshot) =>
  new Map(rowsOf(members, "HomeAspect").map((row) => [snapshotUint(row.home, 64), snapshotUint(row.aspect, 8)]));

const veilBossSlayers = (members: ConfirmedSnapshot) =>
  new Set(
    rowsOf(members, "Achievement")
      .filter((row) => snapshotUint(row.achievement, 8) === BigInt(nativeAchievementConstants.SLAYER))
      .filter((row) => snapshotUint(row.count, 128) > 0n)
      .map((row) => snapshotUint(row.entity_id, 64)),
  );

function homeAmounts(snapshot: ConfirmedSnapshot, model: "RaceMember" | "GlorySpent", field: string) {
  return new Map(
    rowsOf(snapshot, model).map((row) => [snapshotUint(row.entity_id, 64), snapshotUint(row[field], 128)]),
  );
}

function homeOwners(snapshot: ConfirmedSnapshot) {
  return new Map(
    rowsOf(snapshot, "Structure").map((row) => [snapshotUint(row.entity_id, 64), snapshotUint(row.owner, 252)]),
  );
}

function ownerOf(owners: ReadonlyMap<bigint, bigint>, home: bigint) {
  const owner = owners.get(home);
  if (!owner) throw new Error("race_home_unowned");
  return `0x${owner.toString(16)}`;
}

const rowsOf = (snapshot: ConfirmedSnapshot, name: MemberModel) =>
  snapshot.models.find((model) => model.model === name)!.rows.map((row) => row.value);
