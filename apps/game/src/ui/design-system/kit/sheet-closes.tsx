import { type PointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef } from "react";

import { closeOnSystemBack, DRAG_DOWN_CLOSES_PX, openSheetLayer } from "@/utils/page-layers";

import { words } from "./words";

/**
 * How a sheet closes, whatever it looks like: Escape, and the system back, which closes the sheet rather than the page
 * under it.
 */
export const useSheetCloses = (onClose?: () => void) => {
  const id = useId();
  const close = useLatest(onClose);
  useEffect(() => {
    return openSheetLayer(id, () => close.current);
  }, [id, close]);
};

/**
 * A drag down on a sheet's head closes it, on a touch screen: the handlers to spread on the head, and whether the press
 * that just ended was such a drag (so its click does not act too). A mouse never drags a sheet away.
 */
export const useDragDownCloses = (onClose: () => void) => {
  const from = useRef<number | null>(null);
  const dragged = useRef(false);
  const onPointerDown = (event: PointerEvent) => {
    from.current = event.pointerType === "mouse" ? null : event.clientY;
    dragged.current = false;
  };
  const onPointerUp = (event: PointerEvent) => {
    if (from.current !== null && event.clientY - from.current >= DRAG_DOWN_CLOSES_PX) {
      dragged.current = true;
      onClose();
    }
    from.current = null;
  };
  return { handlers: { onPointerDown, onPointerUp }, dragged };
};

/**
 * A sheet's handle on a phone: a 48 tall strip across its top, `children` its grip. A tap closes the sheet, and so does a
 * drag down.
 */
export const SheetHandle = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => {
  const drag = useDragDownCloses(onClose);
  return (
    <button
      type="button"
      aria-label={words.close}
      {...drag.handlers}
      onClick={() => !drag.dragged.current && onClose()}
      className="flex h-12 w-full shrink-0 touch-none items-center justify-center hud-desk:hidden"
    >
      {children}
    </button>
  );
};

/** The latest value for handlers bound once, refreshed after each render rather than during it. */
export const useLatest = <T,>(value: T) => {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
};

/**
 * The system back closes the sheet, not the page under it. Opening pushes a history entry naming the sheet (on top of
 * the router's own state, so its index is unchanged); a back that lands on an entry without that name closes it. A sheet
 * that replaces one closing in the same press takes over its entry, and one opened while a closed sheet still steps back
 * takes its entry once that step lands, so every entry names a sheet on screen. A sheet closed any other way steps back
 * off its own entry, so the back button never has to be pressed twice.
 */
export const useSystemBackCloses = (onClose?: () => void) => {
  const id = useId();
  const close = useLatest(onClose);
  useEffect(() => {
    return closeOnSystemBack(id, () => close.current);
  }, [id, close]);
};
