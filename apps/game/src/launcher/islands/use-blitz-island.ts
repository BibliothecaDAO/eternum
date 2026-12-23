import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { buildEntryHref } from "@/play/navigation/play-route";
import { type BlitzQueue, useBlitzQueue, useBlitzQueueAction } from "@/shell/blitz-queue/blitz-queue";
import { words } from "@/ui/design-system/kit/words";

import type { IslandGame } from "./islands-screen";

const BLITZ_GAME = "blitz";

const gamesOf = ({ open }: BlitzQueue["window"], join: () => void): readonly IslandGame[] =>
  open ? [{ key: BLITZ_GAME, name: words.blitzQueue.openNow, entry: { word: words.app.enter, press: join } }] : [];

export const useBlitzIsland = (signedIn: boolean) => {
  const { data: queue } = useBlitzQueue(signedIn);
  const { mutate } = useBlitzQueueAction();
  const navigate = useNavigate();
  const chainId = queue?.match?.chainId;
  const gameId = queue?.match?.gameId ?? null;
  useEffect(() => {
    if (chainId !== undefined && gameId !== null) navigate(buildEntryHref({ chainId, gameId }));
  }, [chainId, gameId, navigate]);
  return {
    games: signedIn && queue ? gamesOf(queue.window, () => mutate("join")) : [],
    queue: signedIn ? (queue ?? null) : null,
    leave: () => mutate("leave"),
  };
};
