import { useEffect, useState } from "react";
import { create } from "zustand";

import { useAnnouncedBanner } from "@/shell/standing-prompts";

import { useStandingPlace } from "../standing";

const useOpenWindows = create<{ open: number }>(() => ({ open: 0 }));

export const useIsWindowOpen = (): boolean => useOpenWindows(({ open }) => open > 0);

export const useCountsAsOpen = (): void =>
  useEffect(() => {
    useOpenWindows.setState(({ open }) => ({ open: open + 1 }));
    return () => useOpenWindows.setState(({ open }) => ({ open: open - 1 }));
  }, []);

export const useCardOverPlace = (card: string, due: boolean): boolean => {
  const [held, setHeld] = useState(false);
  const isPlaceDrawn = useStandingPlace(({ drawn }) => drawn);
  const isClear = !useIsWindowOpen();
  const shown = useAnnouncedBanner(due && (held || (isPlaceDrawn && isClear)) ? card : null);
  if (shown !== held) setHeld(shown);
  return shown;
};
