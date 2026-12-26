import { useCallback } from "react";
import { type NavigateFunction, type To, useMatch, useNavigate } from "react-router-dom";
import { create } from "zustand";

import { GAMES_PATH } from "../places-route";

type Crossing = "waiting" | "open" | "crossed";

interface CrossingState {
  crossing: Crossing;
  asking: boolean;
  heldFor: string | null;
  waitsToEnter: boolean;
}

export const useCrossing = create<CrossingState>()(() => ({
  crossing: "waiting",
  asking: false,
  heldFor: null,
  waitsToEnter: true,
}));

export const useGameAtTheGate = (): string | null => {
  const at = useMatch("/g/:chain/:game/*")?.params;
  return at ? `${at.chain}:${at.game}` : null;
};

export const holdAtTheGate = (game: string): void => useCrossing.setState({ heldFor: game });

export const letGoOfTheGate = (): void =>
  useCrossing.setState(({ crossing }) => ({ heldFor: null, waitsToEnter: crossing === "waiting" }));

export const standAtTheGate = (): void =>
  useCrossing.setState(({ heldFor }) => ({ crossing: "waiting", waitsToEnter: heldFor === null }));

export const useWaitsToEnter = (): boolean => {
  const isHeld = useIsHeldAtTheGate();
  return useCrossing((state) => state.waitsToEnter) && !isHeld;
};

export const useIsHeldAtTheGate = (): boolean => {
  const game = useGameAtTheGate();
  return useCrossing(({ heldFor }) => heldFor !== null && heldFor === game);
};

export const useNavigateOffTheGate = (): ((to: To) => void) => {
  const navigate: NavigateFunction = useNavigate();
  const isHeld = useIsHeldAtTheGate();
  const game = useGameAtTheGate();
  return useCallback(
    (to) => {
      if (isHeld) navigate(GAMES_PATH, { replace: true, state: { picked: game } });
      navigate(to);
    },
    [navigate, isHeld, game],
  );
};

export const openMatchGate = (): void =>
  useCrossing.setState(({ crossing }) => (crossing === "waiting" ? { crossing: "open" } : { crossing }));
