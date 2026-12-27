import { useMatch } from "react-router-dom";
import { create } from "zustand";

import { isEntryWaitingForEnter, noteEntryWaitsForEnter } from "@/utils/page-layers";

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

export const holdAtTheGate = (game: string): void => {
  noteEntryWaitsForEnter(true);
  useCrossing.setState({ heldFor: game });
};

export const isHeldFor = (game: string): boolean => useCrossing.getState().heldFor === game;

export const letGoOfTheGate = (): void => {
  noteEntryWaitsForEnter(false);
  useCrossing.setState(({ crossing }) => ({ heldFor: null, waitsToEnter: crossing === "waiting" }));
};

export const leaveTheGate = (): void => useCrossing.setState({ heldFor: null });

export const standAtTheGate = (game: string | null): void => {
  const heldFor = isEntryWaitingForEnter() ? game : null;
  useCrossing.setState({ crossing: "waiting", heldFor, waitsToEnter: heldFor === null });
};

export const useWaitsToEnter = (): boolean => {
  const isHeld = useIsHeldAtTheGate();
  return useCrossing((state) => state.waitsToEnter) && !isHeld;
};

export const useIsHeldAtTheGate = (): boolean => {
  const game = useGameAtTheGate();
  return useCrossing(({ heldFor }) => heldFor !== null && heldFor === game);
};

export const openMatchGate = (): void =>
  useCrossing.setState(({ crossing }) => (crossing === "waiting" ? { crossing: "open" } : { crossing }));
