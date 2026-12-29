import { useCallback, useEffect } from "react";

import type { PlaceScreen } from "@/three/launcher/place";

import { useGameAtTheGate, useIsHeldAtTheGate } from "../gate/crossing";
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

const useLandBehindTheGate = (isShown: boolean, isEntering: boolean, hasLanded: boolean): void =>
  useEffect(() => {
    if (isEntering || !hasLanded) return;
    let isWanted = true;
    void (isShown ? buildMeadowBehindTheGate : showNothingBehindTheGate)(() => isWanted);
    return () => {
      isWanted = false;
    };
  }, [isShown, isEntering, hasLanded]);

export const GamesView = () => {
  const hasLanded = useHasLanded();
  const { screen: facts, behind, foundsBehind, queue, leaveQueue } = useGamesFacts(hasLanded);
  const isAtTheGate = useStandingPlace(({ standing }) => standing?.name === "gate");
  const { signAt, tell, turnTo } = useBuiltPlace(isAtTheGate ? "gate" : "games")!;
  const { games } = facts;
  useEffect(() => {
    tell(openGates(games));
  }, [tell, games]);
  const isHeld = useIsHeldAtTheGate();
  const isEntering = useGameAtTheGate() !== null && !isHeld;
  useEffect(() => {
    if (!isEntering) turnTo(behind);
  }, [turnTo, behind, isEntering]);
  useLandBehindTheGate(foundsBehind, isEntering, hasLanded);
  usePlaceView(
    useCallback(
      (screen: PlaceScreen) => gamesScreen({ ...facts, hasLanded }, screen, signAt),
      [facts, hasLanded, signAt],
    ),
  );
  return queue && <BlitzQueueWindow queue={queue} leave={leaveQueue} />;
};
