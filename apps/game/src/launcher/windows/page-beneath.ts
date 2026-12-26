import { useEffect, useState } from "react";
import { type Location, useLocation } from "react-router-dom";
import { create } from "zustand";

import { useGameAtTheGate, useIsHeldAtTheGate } from "../gate/crossing";
import { GAMES_PATH, isPlaceAddress } from "../places-route";
import { windowAt } from "./window-address";

const HOME: Location = { pathname: "/", search: "", hash: "", state: null, key: "home" };

const gamesPicking = (game: string | null): Location => ({
  ...HOME,
  pathname: GAMES_PATH,
  state: { picked: game, isBeneath: true },
  key: `games:${game}`,
});

const useWindowsOverPlaces = create<{ open: number }>(() => ({ open: 0 }));

export const useStandsOverPlace = (): void =>
  useEffect(() => {
    useWindowsOverPlaces.setState(({ open }) => ({ open: open + 1 }));
    return () => useWindowsOverPlaces.setState(({ open }) => ({ open: open - 1 }));
  }, []);

const isMatch = ({ pathname }: Location): boolean => pathname.startsWith("/g/") || pathname.startsWith("/lab/");

export const usePageBeneath = (): Location => {
  const location = useLocation();
  const [page, setPage] = useState(HOME);
  const isOver = useWindowsOverPlaces(({ open }) => open > 0);
  const isWindow = windowAt(location) !== null;
  const isHeld = useIsHeldAtTheGate();
  const game = useGameAtTheGate();
  const beneath = isHeld ? gamesPicking(game) : location;
  if (!isWindow && page.key !== beneath.key) setPage(beneath);
  if (isWindow) return isPlaceAddress(page.pathname) ? page : HOME;
  return isOver && !isPlaceAddress(location.pathname) && !isMatch(location) ? HOME : location;
};
