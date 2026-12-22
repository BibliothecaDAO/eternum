import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { button } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import type { PlaceScreen } from "@/three/launcher/place";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH } from "../places-route";
import { usePlaceView } from "../use-place-view";

export const HomeView = () => {
  const navigate = useNavigate();
  usePlaceView(
    useCallback(
      ({ width, height }: PlaceScreen) =>
        column([button(words.app.play, () => navigate(ISLANDS_PATH), { kind: "primary", size: "large" })], {
          width,
          height,
          align: "center",
          justify: "end",
          pad: [0, 0, 48, 0],
        }),
      [navigate],
    ),
  );
  return null;
};
