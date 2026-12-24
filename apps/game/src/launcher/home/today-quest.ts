import { readGameRows, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import { dailyQuests, questObjective } from "@bibliothecadao/types";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { requireOpenShard } from "@/runtime/world/shards";
import { sendGameOrder } from "@/shell/game-order";
import { type DirectoryGame, gameRefOf, useAwaitDirectoryBlock, useRealmsPlayer } from "@/shell/herald";
import { directoryDay } from "@/shell/season";
import { seasonRealm } from "@/shell/season-pick";

interface QuestDay {
  home: number;
  day: number;
  claimDay: number;
  objective: string;
  progress: number;
  target: number;
}

export interface TodayQuest extends QuestDay {
  standing: "running" | "ready" | "claiming" | "failed";
  claim: () => void;
}

const questDayOf = (game: DirectoryGame, now: number): QuestDay | null => {
  const quest = game.player_state?.today_quest;
  const realm = seasonRealm(game);
  const { day } = directoryDay(game, now);
  const asked = dailyQuests.find(({ id }) => id === quest?.quest_id);
  if (!quest || !realm || day === undefined || !asked) return null;
  return {
    home: realm.entity_id,
    day,
    claimDay: day - 1,
    objective: questObjective(asked),
    progress: Math.min(quest.progress, quest.target),
    target: quest.target,
  };
};

const isCollected = (snapshot: HeraldGameSnapshot, { home, claimDay }: Pick<QuestDay, "home" | "claimDay">): boolean =>
  snapshot.models
    .filter(({ model }) => model === "LaborGrant")
    .some(({ rows }) => rows.some(({ value }) => Number(value.home) === home && Number(value.day) === claimDay));

const isDone = ({ progress, target }: QuestDay): boolean => target > 0 && progress >= target;

const useCollected = (game: DirectoryGame | null, quest: QuestDay | null): boolean | undefined => {
  const player = useRealmsPlayer().data;
  const asked = game && quest && isDone(quest) && player ? { ref: gameRefOf(game), quest, player } : null;
  return useQuery({
    queryKey: ["launcher", "quest-collected", game?.chainId, game?.game_id, quest?.home, quest?.claimDay, player],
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
    mutationFn: async ({ home, claimDay, retrying }: { home: number; claimDay: number; retrying: boolean }) => {
      if (!game || identity.status !== "signed-in") throw new Error("No player is signed in to claim the quest");
      return sendGameOrder(gameRefOf(game), identity.session.user.realmsId, retrying, (client, signer) =>
        client.setup.systemCalls.claim_daily_quest({ signer, home, day: claimDay }),
      );
    },
    onSuccess: (block) => {
      if (block !== null) awaitDirectoryBlock(block);
    },
  });
  if (!quest) return null;
  const claim = () => {
    if (!claiming.isPending)
      claiming.mutate({ home: quest.home, claimDay: quest.claimDay, retrying: claiming.isError });
  };
  if (!isDone(quest)) return { ...quest, standing: "running", claim };
  const ownPress = claiming.variables?.claimDay === quest.claimDay && claiming.variables.home === quest.home;
  if (collected !== false || (ownPress && claiming.isSuccess)) return null;
  if (!ownPress || claiming.isIdle) return { ...quest, standing: "ready", claim };
  return { ...quest, standing: claiming.isError ? "failed" : "claiming", claim };
};
