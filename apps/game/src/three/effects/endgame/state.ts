import { uniform } from "three/tsl";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { gameEndTimeline } from "./sequence";
import { resetEndgameField, endgameClock, endgameSettle } from "./field";

export const mapAnimationTime = uniform(0);
export const mistAnimationTime = uniform(0);
mapAnimationTime.onFrameUpdate((frame) => {
  if (!gameEndTimeline.frame.finished) mapAnimationTime.value = frame.time;
  return mapAnimationTime.value;
});
mistAnimationTime.onFrameUpdate((frame) => {
  if (!gameEndTimeline.frame.finished && useSeasonEndingStore.getState().phase === "playing") {
    mistAnimationTime.value = frame.time;
  }
  return mistAnimationTime.value;
});

export function advanceGameEnd(gameId: number, ended: boolean, deltaSeconds: number) {
  const frame = gameEndTimeline.observe(gameId, ended, deltaSeconds);
  if (frame.phase === "live") resetEndgameField();
  endgameClock.value = frame.seconds;
  endgameSettle.value = frame.settle;
  return frame;
}
export function resetGameEnd(): void {
  gameEndTimeline.reset();
  resetEndgameField();
}
