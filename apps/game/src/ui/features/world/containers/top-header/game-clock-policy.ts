import { message, formatGameClock } from "@bibliothecadao/types";
import { hasFiniteSeasonEnd } from "@/ui/features/world/utils/season-timing";
import { words } from "@/ui/design-system/kit/words";

export function resolveGameClock({
  startAt,
  endAt,
  now,
  armyTickSeconds,
  gameOver,
}: {
  startAt: number | null;
  endAt: number | null;
  now: number;
  armyTickSeconds: number;
  /** The registry's one answer to "is the season over", closed early or past its end. */
  gameOver: boolean;
}) {
  if (!Number.isFinite(now) || now <= 0 || !hasFiniteSeasonEnd(startAt)) {
    return {
      phase: "unavailable",
      label: words.topBar.clockUnavailable,
      compactLabel: words.topBar.clockUnavailable,
      remainingRatio: null,
    } as const;
  }
  if (now < startAt)
    return {
      phase: "before",
      label: message("notice.startsIn", { time: formatGameClock(startAt - now) }),
      compactLabel: message("notice.startsIn", { time: formatGameClock(startAt - now, { compact: true }) }),
      remainingRatio: null,
    } as const;
  if (!hasFiniteSeasonEnd(endAt))
    return {
      phase: "live",
      label: words.topBar.noTimeLimit,
      compactLabel: words.topBar.noTimeLimit,
      remainingRatio: null,
    } as const;
  if (gameOver)
    return {
      phase: "finished",
      label: words.topBar.gameFinished,
      compactLabel: words.topBar.gameFinished,
      remainingRatio: null,
    } as const;
  if (!Number.isFinite(armyTickSeconds) || armyTickSeconds <= 0) throw new Error("Army tick duration is unavailable");
  const startTick = Math.floor(startAt / armyTickSeconds);
  const totalTicks = Math.max(1, Math.ceil(endAt / armyTickSeconds) - startTick);
  const elapsedTicks = Math.floor(now / armyTickSeconds) - startTick;
  return {
    phase: "live",
    label: words.topBar.timeLeft(formatGameClock(endAt - now)),
    compactLabel: words.topBar.timeLeft(formatGameClock(endAt - now, { compact: true })),
    remainingRatio: Math.max(0, 1 - elapsedTicks / totalTicks),
  } as const;
}
