import { useEffect, useLayoutEffect, useRef } from "react";

import { playSound } from "@/audio/sound-cues";
import { placeScreen } from "@/three/launcher/place";
import type { ThingName } from "@/three/launcher/things";

import { useBuiltPlace } from "../standing";
import { useIsWindowOpen } from "../windows/open-windows";
import type { HallThing } from "@/three/launcher/hall-stands";

const FINGER_SLIPS = 10;

const isOnLand = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea, select, section, [role]") === null;

export const usePressedTrophies = (choose: (trophy: HallThing) => void): void => {
  const place = useBuiltPlace("hall");
  const isCovered = useIsWindowOpen();
  const chosen = useRef(choose);
  useLayoutEffect(() => {
    chosen.current = choose;
  }, [choose]);
  useEffect(() => {
    const things = place?.things;
    if (!place || !things || isCovered) return;
    let pressed: { trophy: ThingName; x: number; y: number } | null = null;
    const trophyUnder = (event: PointerEvent): ThingName | null => {
      if (!isOnLand(event)) return null;
      const screen = placeScreen();
      const trophy = things.at(event.clientX, event.clientY, place.stand(screen), screen);
      return trophy && place.hall.isStanding(trophy as unknown as HallThing) ? trophy : null;
    };
    const show = (trophy: ThingName | null, isPointed = false) => {
      if (isPointed) things.point(trophy);
      else things.light(trophy);
      document.documentElement.style.cursor = trophy ? "pointer" : "";
    };
    const heard = {
      pointermove: (event: PointerEvent) => {
        if (event.pointerType === "mouse") show(trophyUnder(event), true);
      },
      pointerdown: (event: PointerEvent) => {
        const trophy = event.isPrimary && event.button === 0 ? trophyUnder(event) : null;
        pressed = trophy && { trophy, x: event.clientX, y: event.clientY };
        show(trophy);
      },
      pointerup: (event: PointerEvent) => {
        const from = pressed;
        pressed = null;
        if (event.pointerType !== "mouse") show(null);
        if (!from || trophyUnder(event) !== from.trophy) return;
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > FINGER_SLIPS) return;
        playSound("ui.click");
        chosen.current(from.trophy as unknown as HallThing);
      },
      pointercancel: () => {
        pressed = null;
        show(null);
      },
    };
    const leaving = new AbortController();
    for (const [name, hear] of Object.entries(heard))
      window.addEventListener(name, hear as EventListener, { signal: leaving.signal });
    return () => {
      leaving.abort();
      show(null);
    };
  }, [place, isCovered]);
};
