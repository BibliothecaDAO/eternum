import { useCallback } from "react";

import { useMonotonicLoadingProgress } from "@/game-entry/loading-progress";
import type { PlaceScreen } from "@/three/launcher/place";
import { TONE, TYPE } from "@/three/ui/ui-kit";
import { column, text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceView } from "../use-place-view";

export const GateView = () => {
  const percent = useMonotonicLoadingProgress();
  usePlaceView(
    useCallback(
      ({ width, height }: PlaceScreen) =>
        column([text(`${words.doorway.entering} ${percent}%`, TYPE.heading, TONE.gold)], {
          width,
          height,
          align: "center",
          justify: "end",
          pad: [0, 0, 48, 0],
        }),
      [percent],
    ),
  );
  return null;
};
