import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { button } from "@/three/ui/ui-kit";
import { stack } from "@/three/ui/ui-node";
import type { PlaceScreen } from "@/three/launcher/place";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH } from "../places-route";
import { usePlaceView } from "../use-place-view";

export const HomeView = () => {
  const navigate = useNavigate();
  usePlaceView(
    useCallback(
      ({ width, height }: PlaceScreen) =>
        stack([button(words.app.play, () => navigate(ISLANDS_PATH), { kind: "primary", size: "large" })], {
          width,
          height,
          align: "end",
          justify: "center",
          pad: [0, 0, 48, 0],
        }),
      [navigate],
    ),
  );
  return null;
};
