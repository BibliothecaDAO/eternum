import { raceRewards, type RaceFacts, type RaceReward } from "@bibliothecadao/types";
import { ShardReader, type ShardConnection } from "./shard-rpc";
import { optionalRow, readConfirmedSnapshot, snapshotUint, type ConfirmedSnapshot } from "./shard-snapshot";

const RESULT_MODELS = ["RaceResult", "AspectHyperstructure"] as const;
const MEMBER_MODELS = ["HomeAspect", "RaceMember", "Structure"] as const;

export interface OwedRaceReward extends RaceReward {
  owner: string;
}

export interface FinishedRace {
  total: bigint;
  rewards: OwedRaceReward[];
}

export async function readFinishedRace(
  connection: ShardConnection,
  heraldUrl: string,
  gameId: number,
  network: typeof fetch = fetch,
): Promise<FinishedRace | null> {
  const race = await readConfirmedSnapshot(connection, heraldUrl, gameId, RESULT_MODELS, network);
  const result = optionalRow(race, "RaceResult");
  if (!result) return null;
  const members = await readConfirmedSnapshot(connection, heraldUrl, gameId, MEMBER_MODELS, network, {
    aspectMembers: true,
  });
  const oldest = Math.min(race.confirmed_block, members.confirmed_block);
  const confirmed = await new ShardReader(connection).header(oldest);
  if (BigInt(confirmed.timestamp) < snapshotUint(result.ended_at, 64)) return null;
  const { total, rewards } = raceRewards(raceFacts(race, members, result.winner));
  const owners = homeOwners(members);
  return { total, rewards: rewards.map((reward) => ({ ...reward, owner: ownerOf(owners, reward.home) })) };
}

function raceFacts(race: ConfirmedSnapshot, members: ConfirmedSnapshot, winner: unknown): RaceFacts {
  const glory = new Map(
    rowsOf(members, "RaceMember").map((row) => [snapshotUint(row.entity_id, 64), snapshotUint(row.glory, 128)]),
  );
  return {
    winner: winner === null ? null : Number(snapshotUint(winner, 8)),
    heights: rowsOf(race, "AspectHyperstructure").map((row) => ({
      aspect: Number(snapshotUint(row.aspect, 8)),
      height: Number(snapshotUint(row.height, 32)),
    })),
    members: rowsOf(members, "HomeAspect").map((row) => {
      const home = snapshotUint(row.home, 64);
      return { home, aspect: Number(snapshotUint(row.aspect, 8)), glory: glory.get(home) ?? 0n };
    }),
  };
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
