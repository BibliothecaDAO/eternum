import { raceRewards, type RaceHolding, type RaceReward } from "@bibliothecadao/types";
import type { ShardConnection } from "./shard-rpc";
import { optionalRow, readConfirmedSnapshot, snapshotUint, type ConfirmedSnapshot } from "./shard-snapshot";

const RESULT_MODELS = ["RaceResult"] as const;
const MEMBER_MODELS = ["HomeAspect", "RaceMember", "GlorySpent", "Structure"] as const;

export interface OwedRaceReward extends RaceReward {
  owner: string;
}

export interface FinishedRace {
  total: bigint;
  rewards: OwedRaceReward[];
}

export interface RaceHoldings {
  members: RaceHolding[];
  owners: ReadonlyMap<bigint, bigint>;
}

export async function readRaceHoldings(
  connection: ShardConnection,
  heraldUrl: string,
  gameId: number,
  network: typeof fetch = fetch,
): Promise<RaceHoldings | null> {
  const race = await readConfirmedSnapshot(connection, heraldUrl, gameId, RESULT_MODELS, network);
  if (!optionalRow(race, "RaceResult")) return null;
  const members = await readConfirmedSnapshot(connection, heraldUrl, gameId, MEMBER_MODELS, network, {
    aspectMembers: true,
  });
  if (members.confirmed_block < race.confirmed_block) return null;
  return { members: heldGlory(members), owners: homeOwners(members) };
}

export function owedRace(holdings: RaceHoldings, pool: bigint): FinishedRace {
  const { total, rewards } = raceRewards(holdings.members, pool);
  return { total, rewards: rewards.map((reward) => ({ ...reward, owner: ownerOf(holdings.owners, reward.home) })) };
}

function heldGlory(members: ConfirmedSnapshot): RaceHolding[] {
  const won = homeAmounts(members, "RaceMember", "glory");
  const spent = homeAmounts(members, "GlorySpent", "spent");
  return rowsOf(members, "HomeAspect").map((row) => {
    const home = snapshotUint(row.home, 64);
    return { home, held: (won.get(home) ?? 0n) - (spent.get(home) ?? 0n) };
  });
}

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

const rowsOf = (snapshot: ConfirmedSnapshot, name: (typeof RESULT_MODELS | typeof MEMBER_MODELS)[number]) =>
  snapshot.models.find((model) => model.model === name)!.rows.map((row) => row.value);
