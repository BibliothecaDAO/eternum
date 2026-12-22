import { useEffect } from "react";

import { usePopoverStore } from "@/hooks/store/use-popover-store";
import { framePlaces } from "@/three/game-ui/frame-places";
import { useGameFinished } from "@/ui/features/world/containers/top-header/game-clock";
import { GAME_FINISHED_POPOVER_ID } from "@/ui/features/world/containers/top-header/game-finished-pill";
import { useOpenResults } from "@/ui/features/world/containers/top-header/see-results";

import { finishedCard, type FinishedView } from "./game-finished";

export const useGameFinishedView = (): FinishedView | null => {
  const finished = useGameFinished();
  const open = usePopoverStore((popovers) => popovers.openId === GAME_FINISHED_POPOVER_ID);
  const toggle = usePopoverStore((popovers) => popovers.toggle);
  const close = usePopoverStore((popovers) => popovers.close);
  const seeResults = useOpenResults();
  useEffect(() => {
    if (!finished || !open) return;
    return framePlaces.stand("underBar", { build: ({ look }) => finishedCard(look, { seeResults, close }) });
  }, [finished, open, seeResults, close]);
  return finished ? { open, press: () => toggle(GAME_FINISHED_POPOVER_ID) } : null;
};
