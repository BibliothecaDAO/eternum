import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { playLauncherSound } from "@/audio/launcher-sounds";
import { type Place, placeScreen } from "@/three/launcher/place";
import type { ThingName } from "@/three/launcher/things";

import { useIsWindowOpen } from "./windows/open-windows";

type ThingWays = Readonly<Partial<Record<ThingName, () => void>>>;

const FINGER_SLIPS = 10;

const isOnLand = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea, select, [role]") === null;

export const usePressedThings = (place: Place | null, ways: ThingWays | null): ThingName | null => {
  const [pointed, tellPointed] = useState<ThingName | null>(null);
  const isCovered = useIsWindowOpen();
  const leads = useRef(ways);
  useLayoutEffect(() => {
    leads.current = ways;
  }, [ways]);
  const canPress = ways !== null && !isCovered;
  useEffect(() => {
    const things = place?.things;
    if (!place || !things || !canPress) return;
    let pressed: { thing: ThingName; x: number; y: number } | null = null;
    const thingUnder = (event: PointerEvent): ThingName | null => {
      if (!isOnLand(event)) return null;
      const screen = placeScreen();
      const thing = things.at(event.clientX, event.clientY, place.stand(screen), screen);
      return thing && leads.current?.[thing] ? thing : null;
    };
    const show = (thing: ThingName | null, isPointed = false) => {
      if (isPointed) things.point(thing);
      else things.light(thing);
      tellPointed(isPointed ? thing : null);
      document.documentElement.style.cursor = thing ? "pointer" : "";
    };
    const heard = {
      pointermove: (event: PointerEvent) => {
        if (event.pointerType === "mouse") show(thingUnder(event), true);
      },
      pointerdown: (event: PointerEvent) => {
        const thing = event.isPrimary && event.button === 0 ? thingUnder(event) : null;
        pressed = thing && { thing, x: event.clientX, y: event.clientY };
        show(thing);
      },
      pointerup: (event: PointerEvent) => {
        const from = pressed;
        pressed = null;
        if (event.pointerType !== "mouse") show(null);
        if (!from || thingUnder(event) !== from.thing) return;
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > FINGER_SLIPS) return;
        playLauncherSound("ui.click");
        leads.current?.[from.thing]?.();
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
  }, [place, canPress]);
  return pointed;
};
