import { useCallback, useEffect } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import {
  buildMeadowBehindTheGate,
  showNothingBehindTheGate,
  useBuiltPlace,
  useHasLanded,
  useStandingPlace,
} from "../standing";
import { usePlaceView } from "../use-place-view";
import { BlitzQueueWindow } from "./blitz-queue-window";
import { GAMES_IN_ORDER, type GamesByMode, gamesScreen } from "./games-screen";
import { useGamesFacts } from "./use-games-facts";

const openGates = (games: GamesByMode | null) =>
  Object.fromEntries(
    GAMES_IN_ORDER.map((mode) => [mode, games?.[mode].some(({ isOpen }) => isOpen) ?? false]),
  ) as Record<(typeof GAMES_IN_ORDER)[number], boolean>;

const useLandBehindTheGate = (isShown: boolean, isAtTheGate: boolean, hasLanded: boolean): void =>
  useEffect(() => {
    if (isAtTheGate || !hasLanded) return;
    let isWanted = true;
    void (isShown ? buildMeadowBehindTheGate : showNothingBehindTheGate)(() => isWanted);
    return () => {
      isWanted = false;
    };
  }, [isShown, isAtTheGate, hasLanded]);

export const GamesView = () => {
  const { screen: facts, foundsBehind, queue, leaveQueue } = useGamesFacts();
  const isAtTheGate = useStandingPlace(({ standing }) => standing?.name === "gate");
  const { signAt, tell } = useBuiltPlace(isAtTheGate ? "gate" : "games")!;
  const { games } = facts;
  const hasLanded = useHasLanded();
  useEffect(() => {
    tell(openGates(games));
  }, [tell, games]);
  useLandBehindTheGate(foundsBehind, isAtTheGate, hasLanded);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => gamesScreen({ ...facts, hasLanded }, screen, signAt),
      [facts, hasLanded, signAt],
    ),
  );
  return queue && <BlitzQueueWindow queue={queue} leave={leaveQueue} />;
};
