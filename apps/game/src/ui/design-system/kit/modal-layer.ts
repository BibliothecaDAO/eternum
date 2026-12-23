import { type RefObject, useEffect, useId } from "react";

import { openModalLayer } from "@/utils/page-layers";

import { useLatest } from "./sheet-closes";

export const useModalLayer = (layer: RefObject<HTMLElement | null>, onClose?: () => void) => {
  const id = useId();
  const close = useLatest(onClose);
  useEffect(() => {
    return layer.current ? openModalLayer(layer.current, id, () => close.current) : undefined;
  }, [layer, id, close]);
};
