import { useEffect, useState } from "react";

import { useRealtimeChatStore } from "../model/store";

export const useTimeoutLeft = (): number | null => {
  const until = useRealtimeChatStore((state) => state.timedOutUntil);
  const [, tick] = useState(0);
  const left = until === null ? 0 : Math.max(0, until - Date.now()) / 1000;
  const isTimedOut = left > 0;
  useEffect(() => {
    if (!isTimedOut) return;
    const clock = setInterval(() => tick((count) => count + 1), 1_000);
    return () => clearInterval(clock);
  }, [isTimedOut, until]);
  return isTimedOut ? left : null;
};
