import { useEffect, useRef } from "react";

import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { useFrameSheet } from "../use-frame-sheet";

export const ARMY_LOST_MS = 3_000;
const SKULL = 36;
const LEAST_TITLE = 13;

export const ArmyLostSheet = ({ onClose }: { onClose: () => void }) => {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const closes = setTimeout(() => close.current(), ARMY_LOST_MS);
    return () => clearTimeout(closes);
  }, []);
  useFrameSheet({ label: words.fight.armyLost, close: onClose, build: (space) => armyLost(onClose, space) });
  return null;
};

const armyLost = (close: () => void, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: { spoken: words.fight.armyLost },
    cue: [lostLine(look, width)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-army-lost": "" },
    body: [],
  });

const lostLine = (look: HudLook, width: number): UiBox =>
  row(
    [
      image(iconUrl("skull"), SKULL),
      column(
        [
          text(words.fight.armyLost, look.windowTitle(width), look.tone.ink, {
            element: { tag: "h2" },
            lines: 1,
            shrink: true,
            leastSize: LEAST_TITLE,
          }),
          text(words.fight.armyLostNext, look.type.label, look.tone.ink, { shrink: true }),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: 10, grow: 1, align: "center", element: { tag: "div", attributes: { role: "status" } } },
  );
