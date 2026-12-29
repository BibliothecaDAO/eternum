import { useEffect, useLayoutEffect, useRef } from "react";

import { playLauncherSound } from "@/audio/launcher-sounds";
import { placeScreen } from "@/three/launcher/place";
import type { HomePlace } from "@/three/launcher/skins";
import type { SkinsSight } from "@/three/launcher/skins-stand";

import { isOnLand } from "../use-pressed-things";
import { useIsWindowOpen } from "../windows/open-windows";

const FINGER_SLIPS = 6;
const CURSORS = { castle: "grab", army: "pointer" } as const satisfies Record<SkinsSight, string>;

export const useTurnedCastle = (
  place: HomePlace | null,
  open: ((section: SkinsSight) => void) | null,
  onGround: () => void,
): void => {
  const isCovered = useIsWindowOpen();
  const opens = useRef(open);
  const ground = useRef(onGround);
  useLayoutEffect(() => {
    opens.current = open;
    ground.current = onGround;
  }, [open, onGround]);
  useEffect(() => {
    if (!place || isCovered) return;
    let held: { x: number; from: number; sight: SkinsSight | null; hasTurned: boolean } | null = null;
    const under = (event: PointerEvent) =>
      isOnLand(event) ? place.under(event.clientX, event.clientY, placeScreen()) : null;
    const show = (sight: SkinsSight | null, isPointed = false) => {
      if (isPointed) place.point(sight);
      else place.light(sight);
      document.documentElement.style.cursor = held ? "grabbing" : sight === null ? "" : CURSORS[sight];
    };
    const heard = {
      pointerdown: (event: PointerEvent) => {
        if (!event.isPrimary || event.button !== 0 || !isOnLand(event)) return;
        held = { x: event.clientX, from: event.clientX, sight: under(event), hasTurned: false };
        show(held.sight);
      },
      pointermove: (event: PointerEvent) => {
        if (!held) return void (event.pointerType === "mouse" && event.buttons === 0 && show(under(event), true));
        if (Math.abs(event.clientX - held.from) > FINGER_SLIPS) held.hasTurned = true;
        if (held.hasTurned) place.turn(event.clientX - held.x);
        held.x = event.clientX;
      },
      pointerup: (event: PointerEvent) => {
        const pressed = held;
        held = null;
        show(event.pointerType === "mouse" ? under(event) : null);
        if (!pressed || pressed.hasTurned) return;
        if (!pressed.sight) {
          if (isOnLand(event) && !placeScreen().phone && !under(event)) ground.current();
          return;
        }
        playLauncherSound("ui.click");
        opens.current?.(pressed.sight);
      },
      pointercancel: () => {
        held = null;
        show(null);
      },
    };
    const leaving = new AbortController();
    for (const [name, hear] of Object.entries(heard))
      window.addEventListener(name, hear as EventListener, { signal: leaving.signal });
    return () => {
      leaving.abort();
      place.light(null);
      document.documentElement.style.cursor = "";
    };
  }, [place, isCovered]);
  useEffect(() => {
    return () => place?.faceFront();
  }, [place]);
};
