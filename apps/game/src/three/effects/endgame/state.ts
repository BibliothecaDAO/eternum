import { Vector3 } from "three";
import { uniform, positionWorld, smoothstep } from "three/tsl";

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

export const ringTraveller = uniform(new Vector3(0, 0, -10));
export const crossingLight = () =>
  smoothstep(1.45, 0, positionWorld.xz.sub(ringTraveller.xy).length()).mul(
    smoothstep(0.55, 0, mapAnimationTime.sub(ringTraveller.z).abs()),
  );
