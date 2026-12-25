import { sharedWords } from "@bibliothecadao/types";
import { useCallback } from "react";
import { matchPath, useLocation } from "react-router-dom";

import { useMonotonicLoadingProgress } from "@/game-entry/loading-progress";
import { useDirectory } from "@/shell/herald";
import { directoryDay, seasonDayLabel, seasonDaysOf } from "@/shell/season";
import { useWallClockMinutes } from "@/shell/use-now";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle, outlined, shade, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, stack, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { shareBar } from "../share-bar";
import { usePlaceView } from "../use-place-view";

interface GateFacts {
  title: string;
  day: string | null;
  percent: number;
}

const gateScreen = ({ title, day, percent }: GateFacts, { width, height, phone }: PlaceScreen): UiBox =>
  stack(
    [
      stack([shade(width, 230, "foot", 0.7)], { width, height, align: "end", silent: true }),
      stack(
        [
          column(
            [
              bigTitle(title, { phone, tint: "lilac" }),
              day !== null && text(day, outlined(TYPE.heading), TONE.ink, { lines: 1 }),
              text(words.doorway.entering, outlined(phone ? TYPE.label : TYPE.strong), TONE.gold, {
                lines: 1,
                element: { tag: "span", attributes: { role: "status" } },
              }),
              shareBar(words.doorway.entering, percent),
            ],
            { gap: 8, align: "center" },
          ),
        ],
        { width, height, pad: [0, 0, 28, 0], align: "end", justify: "center" },
      ),
    ],
    { width, height },
  );

const useEnteredGame = () => {
  const { pathname } = useLocation();
  const at = matchPath("/g/:chain/:game/*", pathname)?.params;
  return useDirectory().data?.games.find((game) => game.chainId === at?.chain && String(game.game_id) === at?.game);
};

export const GateView = () => {
  const percent = useMonotonicLoadingProgress();
  const game = useEnteredGame();
  const now = useWallClockMinutes();
  const title = sharedWords.gameModeNames[game?.mode ?? "frontier"];
  const day = game?.mode === "frontier" ? seasonDayLabel(directoryDay(game, now).day, seasonDaysOf(game)) : null;
  usePlaceView(
    useCallback((screen: PlaceScreen) => gateScreen({ title, day, percent }, screen), [title, day, percent]),
  );
  return null;
};
