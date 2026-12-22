import { useCallback } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import { usePlaceView } from "../use-place-view";
import { BlitzQueueWindow } from "./blitz-queue-window";
import { islandsScreen } from "./islands-screen";
import { useIslandsFacts } from "./use-islands-facts";

export const IslandsView = () => {
  const { screen: facts, queue, leaveQueue } = useIslandsFacts();
  usePlaceView(useCallback((screen: PlaceScreen) => islandsScreen(facts, screen), [facts]));
  return queue && <BlitzQueueWindow queue={queue} leave={leaveQueue} />;
};
