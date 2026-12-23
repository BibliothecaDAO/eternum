import { useEffect } from "react";

import { useLatest } from "@/hooks/use-latest";
import { CLICK_SLOP_PX } from "@/three/managers/map-click";

interface MapPress {
  id: number;
  x: number;
  y: number;
  dragged: boolean;
}

export const useMapClick = (onClick: () => void, enabled: boolean): void => {
  const latest = useLatest(onClick);
  useEffect(() => {
    if (!enabled) return;
    let press: MapPress | null = null;
    const isFar = ({ x, y }: MapPress, event: PointerEvent) =>
      Math.hypot(event.clientX - x, event.clientY - y) > CLICK_SLOP_PX;
    const begin = (event: PointerEvent) => {
      const isOnMap = event.target instanceof HTMLCanvasElement;
      press = isOnMap ? { id: event.pointerId, x: event.clientX, y: event.clientY, dragged: false } : null;
    };
    const move = (event: PointerEvent) => {
      if (press?.id === event.pointerId && isFar(press, event)) press.dragged = true;
    };
    const end = (event: PointerEvent) => {
      if (press?.id !== event.pointerId) return;
      const isClick = !press.dragged && !isFar(press, event);
      press = null;
      if (isClick) latest.current();
    };
    document.addEventListener("pointerdown", begin, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", end, true);
    return () => {
      document.removeEventListener("pointerdown", begin, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
    };
  }, [enabled, latest]);
};
