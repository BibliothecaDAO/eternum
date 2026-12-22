import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { buildEntryHref } from "@/play/navigation/play-route";
import { type BlitzQueue, secondsOf, useBlitzQueue, useBlitzQueueAction } from "@/shell/blitz-queue/blitz-queue";
import { countdownLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";

import type { IslandSign } from "./islands-screen";

const signOf = ({ open, opensAt }: BlitzQueue["window"], now: number): IslandSign => {
  if (open) return { line: words.blitzQueue.openNow, open: true };
  if (opensAt === null) return { line: words.launcherIslands.notOpenYet, open: false };
  return { line: countdownLine("starts", secondsOf(opensAt), now), open: true };
};

const VISITOR: IslandSign = { line: words.app.signIn, open: true };
const UNREAD: IslandSign = { line: words.homeStep.loading, open: false };

export const useBlitzIsland = (signedIn: boolean, now: number) => {
  const { data: queue } = useBlitzQueue(signedIn);
  const { mutate } = useBlitzQueueAction();
  const navigate = useNavigate();
  const chainId = queue?.match?.chainId;
  const gameId = queue?.match?.gameId ?? null;
  useEffect(() => {
    if (chainId !== undefined && gameId !== null) navigate(buildEntryHref({ chainId, gameId }));
  }, [chainId, gameId, navigate]);
  return {
    sign: signedIn ? (queue ? signOf(queue.window, now) : UNREAD) : VISITOR,
    queue: signedIn ? (queue ?? null) : null,
    join: queue?.window.open ? () => mutate("join") : null,
    leave: () => mutate("leave"),
  };
};
