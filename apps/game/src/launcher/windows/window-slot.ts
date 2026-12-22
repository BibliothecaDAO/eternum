import { createContext, useContext, useLayoutEffect } from "react";

import type { SmallWindow } from "./small-window";

const Slot = createContext<((window: SmallWindow | null) => void) | null>(null);

export const WindowSlot = Slot.Provider;

export const useSmallWindow = (window: SmallWindow): void => {
  const show = useContext(Slot);
  if (!show) throw new Error("A small window is drawn in a place's window slot");
  useLayoutEffect(() => show(window));
  useLayoutEffect(() => () => show(null), [show]);
};
