import type { GameRef } from "@bibliothecadao/eternum/shard";
import { siteKindOf, type SiteKind } from "@bibliothecadao/eternum";
import { gloryAmount } from "@bibliothecadao/eternum/game-client";
import {
  HISTORY_PAGE_LIMIT,
  readGameRows,
  readHerald,
  type HeraldAspectRosterMember,
  type HeraldGameSnapshot,
  type HeraldHistoryEvent,
} from "@bibliothecadao/eternum/game-sync";
import { aspects, sharesRaceReward, type AspectId } from "@bibliothecadao/types";
import { skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { requireOpenShard } from "@/runtime/world/shards";

import { type AspectSeasonGame, gameRefOf, useRealmsPlayer } from "../herald";
import { seasonPlayerAspect } from "../season";
import { seasonRealm } from "../season-pick";
import { wholeLordsOf } from "../value/ledger";
import { useSeasonRewardLedger, useSeasonRewardRoster } from "../value/season-reward";

const HOME_MODELS = ["Structure", "RaceMember", "QuestProgress"] as const;

export type Tally = { count: number; more: boolean };

export type RaceDeeds = {
  home: number;
  height: number;
  level: number;
  deepest: number;
  quests: number;
  sites: { total: number } & Record<SiteKind, number>;
  battles: Tally;
  tiles: Tally;
};

export type RaceHome = RaceDeeds & {
  player: string;
  aspect: AspectId;
  rank: number;
  members: number;
  glory: number;
  lords: number;
};

const numberOf = (value: unknown): number => Number(BigInt(String(value)));

const rowsOf = (snapshot: HeraldGameSnapshot, model: (typeof HOME_MODELS)[number]) =>
  snapshot.models.find((each) => each.model === model)?.rows.map(({ value }) => value) ?? [];

const homeFacts = (snapshot: HeraldGameSnapshot, home: number) => {
  const ofHome = (row: Record<string, unknown>) => numberOf(row.entity_id ?? row.home) === home;
  const structure = rowsOf(snapshot, "Structure").find(ofHome);
  if (!structure) throw new Error(`Herald holds no Realm ${home} for its owner`);
  const member = rowsOf(snapshot, "RaceMember").find(ofHome);
  const { level } = structure.base as { level: unknown };
  const { deepest_depth } = structure.metadata as { deepest_depth: unknown };
  return {
    height: member ? Math.floor(gloryAmount(String(member.contribution))) : 0,
    level: numberOf(level),
    deepest: numberOf(deepest_depth),
    quests: rowsOf(snapshot, "QuestProgress").filter((row) => ofHome(row) && numberOf(row.completed_level) > 0).length,
  };
};

const siteTotals = (payouts: readonly HeraldHistoryEvent[]): RaceDeeds["sites"] => {
  const sites = { total: payouts.length, Camp: 0, Rift: 0, Ruin: 0, Beasts: 0, VeilBoss: 0, DeepShadow: 0 };
  for (const { value } of payouts) {
    const { SitePayout } = value.story as { SitePayout: { category: unknown } };
    sites[siteKindOf(numberOf(SitePayout.category))] += 1;
  }
  return sites;
};

const readRaceDeeds = async ({ chainId, gameId }: GameRef, owner: string, home: number): Promise<RaceDeeds> => {
  const { url } = await requireOpenShard(chainId);
  const told = (read: { model?: string; story?: string; before?: string }) =>
    readHerald(url, "history", { id: gameId, owner, limit: HISTORY_PAGE_LIMIT, ...read });
  const tally = async (read: { model?: string; story?: string }): Promise<Tally> => {
    const page = await told(read);
    return { count: page.items.length, more: page.next_cursor !== null };
  };
  const everySite = async () => {
    const payouts: HeraldHistoryEvent[] = [];
    for (let before: string | undefined; ; ) {
      const page = await told({ story: "SitePayout", before });
      payouts.push(...page.items);
      if (page.next_cursor === null) return payouts;
      before = page.next_cursor;
    }
  };
  const [snapshot, payouts, battles, tiles] = await Promise.all([
    readGameRows(url, { id: gameId, models: HOME_MODELS, owner }),
    everySite(),
    tally({ model: "BattleEvent" }),
    tally({ story: "ExplorationReward" }),
  ]);
  return { home, ...homeFacts(snapshot, home), sites: siteTotals(payouts), battles, tiles };
};

type RaceHomeRead =
  | { state: "none" }
  | { state: "reading" }
  | { state: "failed"; error: unknown; retry: () => void }
  | { state: "read"; home: RaceHome };

export const raceDeedsKey = ({ chainId, gameId }: GameRef, home: number | undefined) =>
  ["shell", "race-deeds", chainId, gameId, home] as const;

export const useRaceHome = (game: AspectSeasonGame): RaceHomeRead => {
  const { data: player, isPending: namingPlayer } = useRealmsPlayer();
  const ref = gameRefOf(game);
  const realm = seasonRealm(game);
  const aspect = seasonPlayerAspect(game);
  const held = player && realm && aspect !== null ? { player, home: realm.entity_id, aspect } : null;
  const roster = useSeasonRewardRoster(ref, held?.aspect ?? null);
  const paid = useSeasonRewardLedger(ref, held?.home ?? null).data?.paid?.amount ?? 0n;
  const deeds = useQuery({
    queryKey: raceDeedsKey(ref, held?.home),
    queryFn: held ? () => readRaceDeeds(ref, held.player, held.home) : skipToken,
    staleTime: Infinity,
  });
  const home = useMemo(
    () =>
      player && aspect !== null && roster.data && deeds.data
        ? raceHomeOf({ player, aspect, paid }, roster.data, deeds.data)
        : null,
    [player, aspect, paid, roster.data, deeds.data],
  );
  if (!held) return { state: realm && namingPlayer ? "reading" : "none" };
  const failed = [roster, deeds].filter((read) => read.isError && read.data === undefined);
  if (failed[0])
    return { state: "failed", error: failed[0].error, retry: () => failed.forEach((read) => void read.refetch()) };
  if (!roster.data || !deeds.data) return { state: "reading" };
  return home ? { state: "read", home } : { state: "none" };
};

const raceHomeOf = (
  { player, aspect, paid }: { player: string; aspect: AspectId; paid: bigint },
  roster: readonly HeraldAspectRosterMember[],
  deeds: RaceDeeds,
): RaceHome | null => {
  const member = roster.find(({ entity_id }) => Number(entity_id) === deeds.home);
  if (!member) return null;
  return {
    ...deeds,
    player,
    aspect,
    rank: member.rank,
    members: roster.length,
    glory: gloryOf(member),
    lords: wholeLordsOf(paid),
  };
};

export const gloryOf = ({ glory }: HeraldAspectRosterMember): number =>
  sharesRaceReward(BigInt(glory)) ? gloryAmount(glory) : 0;

export const hasDeeds = ({ glory, height, sites, battles, tiles, quests }: RaceHome): boolean =>
  [glory, height, sites.total, battles.count, tiles.count, quests].some((done) => done > 0);

export const useSeasonTotals = ({ chainId, gameId }: GameRef) =>
  useQuery({
    queryKey: ["shell", "season-totals", chainId, gameId],
    queryFn: async () => readHerald((await requireOpenShard(chainId)).url, "stats", { id: gameId }),
    staleTime: Infinity,
  }).data;

export type RaceChampion = { aspect: AspectId; owner: string; glory: number };

export const useRaceChampions = ({ chainId, gameId }: GameRef): RaceChampion[] =>
  useQueries({
    queries: aspects.map(({ id }) => ({
      queryKey: ["shell", "race-champion", chainId, gameId, id],
      queryFn: async () =>
        readHerald((await requireOpenShard(chainId)).url, "aspectMembers", { id: gameId, aspect_id: id, limit: 1 }),
      staleTime: Infinity,
    })),
  }).flatMap(({ data }, index) => {
    const first = data?.members[0];
    return first && sharesRaceReward(BigInt(first.glory))
      ? [{ aspect: aspects[index]!.id, owner: first.owner, glory: gloryAmount(first.glory) }]
      : [];
  });
