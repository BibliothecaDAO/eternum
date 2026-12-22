import { GAME_FAMILIES } from "../../../config/source/common/native-preset-modes";
import { FRONTIER_SEASON } from "../../../config/source/frontier/season";
import bindings from "../../../contracts/l3/world-native/schema/bindings.json";
import { officialChain, readRegisteredShard, rpcAt, type ShardDirectory } from "@realms-world/value-ledger";
import { isRunning, type CalendarStore, type SeasonPhase } from "./calendar";
import { seasonGameName } from "../../../packages/types/src/constants/seasons";

export type SeasonWait = "season_rules_not_deployed" | "season_release_not_open";

export type ReadSeasonWait = (season: SeasonPhase) => Promise<SeasonWait | null>;

export interface DueSeason {
  phase: SeasonPhase;
  wait: SeasonWait | null;
}

export const seasonWaitOn =
  (directory: ShardDirectory): ReadSeasonWait =>
  async ({ season }) => {
    if (season !== FRONTIER_SEASON) return "season_rules_not_deployed";
    return (await opensOnTheseRules(directory)) ? null : "season_release_not_open";
  };

export const readDueSeason = async (
  calendar: CalendarStore,
  readWait: ReadSeasonWait,
  now: number,
): Promise<DueSeason | null> => {
  const phase = (await calendar.list()).find((entry) => entry.phase === "frontier");
  if (!phase || !isRunning(phase, now)) return null;
  if (await calendar.launched(seasonGameName(Date.parse(phase.startsAt) / 1_000))) return null;
  return { phase, wait: await readWait(phase) };
};

const opensOnTheseRules = async (directory: ShardDirectory) => {
  const listed = await officialChain(directory);
  if (!listed) return false;
  const shard = await readRegisteredShard(directory, listed.chainId);
  const [open] = await rpcAt(shard.rpcUrl).callContract({
    contractAddress: shard.contracts.games!,
    entrypoint: "open_release_of",
    calldata: [String(GAME_FAMILIES.frontier)],
  });
  return shard.releases[String(BigInt(open ?? 0))]?.schema === bindings.schemaIdentity;
};
