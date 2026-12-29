import { useEffect, useLayoutEffect, useRef } from "react";

import { playLauncherSound } from "@/audio/launcher-sounds";
import { type Place, placeScreen } from "@/three/launcher/place";
import type { ThingName } from "@/three/launcher/things";

import { useIsWindowOpen } from "./windows/open-windows";

type ThingWays = Readonly<Partial<Record<ThingName, () => void>>>;

const FINGER_SLIPS = 10;

export const isOnLand = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea, select, section, [role]") === null;

export const usePressedThings = (
  place: Place | null,
  ways: ThingWays | null,
  onLight?: (thing?: ThingName) => void,
  onGround?: () => void,
): void => {
  const isCovered = useIsWindowOpen();
  const leads = useRef(ways);
  const ground = useRef(onGround);
  useLayoutEffect(() => {
    leads.current = ways;
    ground.current = onGround;
  }, [ways, onGround]);
  const canPress = ways !== null && Object.keys(ways).length > 0 && !isCovered;
  useEffect(() => {
    const things = place?.things;
    if (!place || !things || !canPress) return;
    let pressed: { thing: ThingName | null; x: number; y: number } | null = null;
    const thingUnder = (event: PointerEvent): ThingName | null => {
      if (!isOnLand(event)) return null;
      const screen = placeScreen();
      const thing = things.at(event.clientX, event.clientY, place.stand(screen), screen);
      return thing && leads.current?.[thing] ? thing : null;
    };
    const signUnder = ({ target }: PointerEvent) => {
      if (!onLight || !(target instanceof Element)) return null;
      const name = target.closest("[data-island]")?.getAttribute("data-island");
      return name && leads.current && Object.hasOwn(leads.current, name) ? (name as ThingName) : null;
    };
    const show = (thing: ThingName | null, isPointed = false) => {
      if (isPointed) things.point(thing);
      else things.light(thing);
      onLight?.(thing ?? undefined);
      document.documentElement.style.cursor = thing ? "pointer" : "";
    };
    const clear = () => {
      pressed = null;
      show(null);
    };
    const heard = {
      pointermove: (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;
        const sign = signUnder(event);
        if (sign) show(sign);
        else show(thingUnder(event), true);
      },
      pointerdown: (event: PointerEvent) => {
        if (!event.isPrimary || event.button !== 0) return clear();
        const thing = thingUnder(event);
        pressed = thing || (ground.current && isOnLand(event)) ? { thing, x: event.clientX, y: event.clientY } : null;
        show(thing ?? signUnder(event));
      },
      pointerup: (event: PointerEvent) => {
        const from = pressed;
        pressed = null;
        if (event.pointerType !== "mouse") show(null);
        if (!from || thingUnder(event) !== from.thing) return;
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > FINGER_SLIPS) return;
        if (from.thing === null) {
          if (isOnLand(event) && !placeScreen().phone) ground.current?.();
          return;
        }
        playLauncherSound("ui.click");
        leads.current?.[from.thing]?.();
      },
      pointercancel: clear,
      blur: clear,
      pointerout: (event: PointerEvent) => {
        if (!event.relatedTarget) clear();
      },
    };
    const leaving = new AbortController();
    for (const [name, hear] of Object.entries(heard))
      window.addEventListener(name, hear as EventListener, { signal: leaving.signal });
    return () => {
      leaving.abort();
      show(null);
    };
  }, [place, canPress, onLight]);
};
