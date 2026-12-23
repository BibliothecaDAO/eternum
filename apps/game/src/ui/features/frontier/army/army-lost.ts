import { useEffect, useRef } from "react";

import type { FrameSpace } from "@/three/game-ui/frame-places";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { useFrameSheet } from "../use-frame-sheet";

export const ARMY_LOST_MS = 3_000;
const SKULL = 48;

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
    title: words.fight.armyLost,
    closing: { label: words.close, iconUrl: iconUrl("close"), close },
    width,
    maxHeight: height,
    attributes: { "data-kit-sheet": "", "data-army-lost": "" },
    body: [
      row(
        [
          image(iconUrl("skull"), SKULL),
          text(words.fight.armyLostNext, look.type.body, look.tone.ink, { shrink: true }),
        ],
        { gap: 12, align: "center", element: { tag: "p", attributes: { role: "status" } } },
      ),
    ],
  });
