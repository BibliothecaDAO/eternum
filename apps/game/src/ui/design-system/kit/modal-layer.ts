import { type RefObject, useEffect, useId } from "react";

import { openModalLayer } from "@/utils/page-layers";

import { useLatest } from "./sheet-closes";

/**
 * A layer that opens over the page, whichever surface draws it (AppModalLayer in the app, HudModalLayer in the HUD):
 * everything outside it inert while it is mounted, the keyboard's focus held in it (taken as it opens, Tab and Shift+Tab
 * going round its controls, given back to what opened it once it closes), and `onClose` on Escape or the system back.
 */
export const useModalLayer = (layer: RefObject<HTMLElement | null>, onClose?: () => void) => {
  const id = useId();
  const close = useLatest(onClose);
  useEffect(() => {
    return layer.current ? openModalLayer(layer.current, id, () => close.current) : undefined;
  }, [layer, id, close]);
};
