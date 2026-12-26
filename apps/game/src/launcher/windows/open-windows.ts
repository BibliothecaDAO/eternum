import { useEffect, useState } from "react";
import { create } from "zustand";

import { useAnnouncedBanner } from "@/shell/standing-prompts";

import { useStandingPlace } from "../standing";

const useOpenWindows = create<{ open: number; seated: number }>(() => ({ open: 0, seated: 0 }));

export const useIsWindowOpen = (): boolean => useOpenWindows(({ open }) => open > 0);

export const useIsSeatTaken = (): boolean => useOpenWindows(({ seated }) => seated > 0);

const count = (windows: number, isSeated: boolean): void =>
  useOpenWindows.setState(({ open, seated }) => ({ open: open + windows, seated: seated + (isSeated ? windows : 0) }));

export const useCountsAsOpen = (isSeated = false): void =>
  useEffect(() => {
    count(1, isSeated);
    return () => count(-1, isSeated);
  }, [isSeated]);

export const useCardOverPlace = (card: string, due: boolean): boolean => {
  const [held, setHeld] = useState(false);
  const isPlaceDrawn = useStandingPlace(({ drawn }) => drawn);
  const isClear = !useIsWindowOpen();
  const shown = useAnnouncedBanner(due && (held || (isPlaceDrawn && isClear)) ? card : null);
  if (shown !== held) setHeld(shown);
  return shown;
};
