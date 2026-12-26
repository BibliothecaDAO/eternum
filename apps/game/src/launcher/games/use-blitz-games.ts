import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { sharedWords } from "@bibliothecadao/types";

import { buildEntryHref } from "@/play/navigation/play-route";
import { type BlitzQueue, useBlitzQueue, useBlitzQueueAction } from "@/shell/blitz-queue/blitz-queue";
import { words } from "@/ui/design-system/kit/words";

import type { OpenGame } from "./games-screen";

const BLITZ_GAME = "blitz";

const gamesOf = ({ open }: BlitzQueue["window"], join: () => void): readonly OpenGame[] =>
  open
    ? [
        {
          key: BLITZ_GAME,
          name: sharedWords.gameModeNames.blitz,
          state: words.blitzQueue.openNow,
          sign: words.blitzQueue.openNow,
          isOpen: true,
          entry: { word: words.app.enter, press: join },
        },
      ]
    : [];

export const useBlitzGames = (signedIn: boolean) => {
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
