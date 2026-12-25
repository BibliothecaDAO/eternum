import { useEffect, useState } from "react";

const QUIET_MS = 2_000;

export const useLessonRests = (isBusy: boolean, nothingPicked: boolean): boolean => {
  const [isAway, setAway] = useState(isBusy);
  useEffect(() => {
    if (isBusy) return setAway(true);
    if (!isAway || !nothingPicked) return;
    const returns = setTimeout(() => setAway(false), QUIET_MS);
    return () => clearTimeout(returns);
  }, [isBusy, nothingPicked, isAway]);
  return isBusy || isAway;
};
