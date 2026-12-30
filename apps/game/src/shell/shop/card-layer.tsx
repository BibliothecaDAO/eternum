import { type ReactNode, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useLatest } from "@/ui/design-system/kit/sheet-closes";
import { openModalLayer } from "@/utils/page-layers";

export const CardLayer = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => {
  const desktop = useHudLayout() === "desktop";
  const layer = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = useLatest(onClose);
  useEffect(() => {
    if (layer.current) return openModalLayer(layer.current, id, () => close.current);
  }, [id, close]);
  return createPortal(
    <div
      ref={layer}
      className={`fixed inset-0 z-[60] flex p-4 ${desktop ? "items-start justify-end overflow-y-auto" : "items-center justify-center bg-kit-ground/80"}`}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {children}
    </div>,
    document.body,
  );
};
