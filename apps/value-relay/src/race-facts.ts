import {
  RACE_TERM_MODELS,
  raceMemberModels,
  racePoolsOf,
  raceRewards,
  raceTermsOf,
  type RacePool,
  type RaceReward,
  type RaceRows,
} from "@bibliothecadao/types";
import type { ShardConnection } from "./shard-rpc";
import { optionalRow, readConfirmedSnapshot, snapshotUint, type ConfirmedSnapshot } from "./shard-snapshot";

export interface OwedRaceReward extends RaceReward {
  owner: string;
}

export interface FinishedRace {
  total: bigint;
  rewards: OwedRaceReward[];
}

export interface RaceHoldings {
  pools: RacePool[];
  owners: ReadonlyMap<bigint, bigint>;
}

export async function readRaceHoldings(
  connection: ShardConnection,
  heraldUrl: string,
  gameId: number,
  network: typeof fetch = fetch,
): Promise<RaceHoldings | null> {
  const race = await readConfirmedSnapshot(connection, heraldUrl, gameId, RACE_TERM_MODELS, network);
  if (!optionalRow(race, "RaceResult")) return null;
  const terms = raceTermsOf(raceRows(race));
  const models = [...raceMemberModels(terms), "Structure"];
  const members = await readConfirmedSnapshot(connection, heraldUrl, gameId, models, network, { aspectMembers: true });
  if (members.confirmed_block < race.confirmed_block) return null;
  return { pools: racePoolsOf(terms, raceRows(members)), owners: homeOwners(members) };
}

export function owedRace(holdings: RaceHoldings, funded: bigint): FinishedRace {
  const { total, rewards } = raceRewards(holdings.pools, funded);
  return { total, rewards: rewards.map((reward) => ({ ...reward, owner: ownerOf(holdings.owners, reward.home) })) };
}

const raceRows = (snapshot: ConfirmedSnapshot): RaceRows => ({
  of: (model) => rowsOf(snapshot, model),
  uint: snapshotUint,
});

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

const rowsOf = (snapshot: ConfirmedSnapshot, name: string) =>
  snapshot.models.find((model) => model.model === name)!.rows.map((row) => row.value);
