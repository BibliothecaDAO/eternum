import { useEffect, useState } from "react";

const wallClockSeconds = () => Math.floor(Date.now() / 1000);

/** Ticks every second for countdowns; presentation only, never a game fact. */
export function useWallClockSeconds(active: boolean = true): number {
  const [now, setNow] = useState(wallClockSeconds);
  useEffect(() => {
    if (!active) return;
    setNow(wallClockSeconds());
    const timer = setInterval(() => setNow(wallClockSeconds()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
