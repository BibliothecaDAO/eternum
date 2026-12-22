import { readGameRows, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import { questCatalog, questObjective } from "@bibliothecadao/types";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { requireOpenShard } from "@/runtime/world/shards";
import { sendGameOrder } from "@/shell/game-order";
import { type DirectoryGame, gameRefOf, useAwaitDirectoryBlock, useRealmsPlayer } from "@/shell/herald";
import { directoryDay } from "@/shell/season";
import { seasonRealm } from "@/shell/season-pick";

export interface QuestDay {
  home: number;
  day: number;
  objective: string;
  progress: number;
  target: number;
}

export interface TodayQuest extends QuestDay {
  standing: "running" | "ready" | "claiming" | "failed";
  claim: () => void;
}

export const questDayOf = (game: DirectoryGame, now: number): QuestDay | null => {
  const quest = game.player_state?.today_quest;
  const realm = seasonRealm(game);
  const { day } = directoryDay(game, now);
  const asked = questCatalog.find(({ id }) => id === quest?.quest_id);
  if (!quest || !realm || day === undefined || !asked) return null;
  return {
    home: realm.entity_id,
    day: day - 1,
    objective: questObjective(asked),
    progress: Math.min(quest.progress, quest.target),
    target: quest.target,
  };
};

export const isCollected = (snapshot: HeraldGameSnapshot, { home, day }: Pick<QuestDay, "home" | "day">): boolean =>
  snapshot.models
    .filter(({ model }) => model === "LaborGrant")
    .some(({ rows }) => rows.some(({ value }) => Number(value.home) === home && Number(value.day) === day));

const isDone = ({ progress, target }: QuestDay): boolean => target > 0 && progress >= target;

const useCollected = (game: DirectoryGame | null, quest: QuestDay | null): boolean | undefined => {
  const player = useRealmsPlayer().data;
  const asked = game && quest && isDone(quest) && player ? { ref: gameRefOf(game), quest, player } : null;
  return useQuery({
    queryKey: ["launcher", "quest-collected", game?.chainId, game?.game_id, quest?.home, quest?.day, player],
    queryFn: asked
      ? async () => {
          const { url } = await requireOpenShard(asked.ref.chainId);
          const read = { id: asked.ref.gameId, models: ["LaborGrant"], owner: asked.player };
          return isCollected(await readGameRows(url, read), asked.quest);
        }
      : skipToken,
    refetchInterval: 30_000,
  }).data;
};

export const useTodayQuest = (game: DirectoryGame | null, now: number): TodayQuest | null => {
  const identity = useIdentitySession();
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const quest = game?.status === "Live" ? questDayOf(game, now) : null;
  const collected = useCollected(game, quest);
  const claiming = useMutation({
    mutationFn: async ({ home, day, retrying }: { home: number; day: number; retrying: boolean }) => {
      if (!game || identity.status !== "signed-in") throw new Error("No player is signed in to claim the quest");
      return sendGameOrder(gameRefOf(game), identity.session.user.realmsId, retrying, (client, signer) =>
        client.setup.systemCalls.claim_daily_quest({ signer, home, day }),
      );
    },
    onSuccess: (block) => {
      if (block !== null) awaitDirectoryBlock(block);
    },
  });
  if (!quest) return null;
  const claim = () => {
    if (!claiming.isPending) claiming.mutate({ home: quest.home, day: quest.day, retrying: claiming.isError });
  };
  if (!isDone(quest)) return { ...quest, standing: "running", claim };
  const ownPress = claiming.variables?.day === quest.day && claiming.variables.home === quest.home;
  if (collected !== false || (ownPress && claiming.isSuccess)) return null;
  if (!ownPress || claiming.isIdle) return { ...quest, standing: "ready", claim };
  return { ...quest, standing: claiming.isError ? "failed" : "claiming", claim };
};
