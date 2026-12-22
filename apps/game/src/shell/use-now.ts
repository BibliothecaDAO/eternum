import { useEffect, useState } from "react";

const MINUTE_MS = 60_000;

const wallClockSeconds = () => Math.floor(Date.now() / 1000);

const useWallClock = (periodMs: number, active: boolean): number => {
  const [now, setNow] = useState(wallClockSeconds);
  useEffect(() => {
    if (!active) return;
    setNow(wallClockSeconds());
    const timer = setInterval(() => setNow(wallClockSeconds()), periodMs);
    return () => clearInterval(timer);
  }, [active, periodMs]);
  return now;
};

export const useWallClockSeconds = (active: boolean = true): number => useWallClock(1000, active);

export const useWallClockMinutes = (): number => useWallClock(MINUTE_MS, true);
