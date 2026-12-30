import { useMonotonicLoadingProgress } from "@/game-entry/loading-progress";

import { type PlaceName, useStandingPlace } from "./standing";

export const usePercentReached = (name: PlaceName): number => {
  const placeShare = useStandingPlace((state) => state.share);
  const matchPercent = useMonotonicLoadingProgress();
  return name === "gate" ? matchPercent : Math.floor(placeShare * 100);
};
