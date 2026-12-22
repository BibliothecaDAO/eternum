import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

import { primeGameEntry } from "@/game-entry-preload";
import { entryHref } from "@/shell/game-links";
import { usePlayFacts } from "@/shell/play/play-facts";
import { useRequestSignIn } from "@/shell/sign-in/connect";
import type { PlaceScreen } from "@/three/launcher/place";
import { button } from "@/three/ui/ui-kit";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { usePlaceView } from "../use-place-view";

export const IslandsView = () => {
  const navigate = useNavigate();
  const requestSignIn = useRequestSignIn();
  const { board, signedIn } = usePlayFacts();
  const season = board?.lead ?? null;
  usePlaceView(
    useCallback(
      ({ width, height }: PlaceScreen) => {
        const enter = () => {
          if (!season) return;
          primeGameEntry();
          const href = entryHref(season.game);
          if (signedIn) navigate(href);
          else requestSignIn(href);
        };
        return column(
          [
            season &&
              button(season.verb === "resume" ? words.app.enterRealm : words.app.play, enter, {
                kind: "primary",
                size: "large",
              }),
          ],
          { width, height, gap: 16, align: "center", justify: "end", pad: [0, 0, 48, 0] },
        );
      },
      [navigate, requestSignIn, season, signedIn],
    ),
  );
  return null;
};
