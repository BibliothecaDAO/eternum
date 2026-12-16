import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { sendOnce } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useFactView } from "@/hooks/use-fact-view";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { isWatching } from "@/utils/can-issue-orders";
import { blitzWinReached, configManager } from "@bibliothecadao/eternum";
import { useEffect } from "react";

import { blitzRaceView } from "./blitz-points";

export const usePointsToWinReached = (): PointsToWinAt => {
  const race = useFactView(blitzRaceView);
  const second = useNowSeconds();
  const spectating = useUIStore(isWatching);
  return { reached: !spectating && blitzWinReached(race, BigInt(second)), second };
};

export const useCountPointsEachSecondWhile = ({ reached, second }: PointsToWinAt) => {
  useEffect(() => {
    if (reached) void countPoints().catch(countAgainNextSecond);
  }, [reached, second]);
};

type PointsToWinAt = { reached: boolean; second: number };

const countPoints = () =>
  sendOnce("count", configManager.getActiveGameId(), true, () => requireActiveGameClient().actions.countPoints());

const countAgainNextSecond = () => undefined;
