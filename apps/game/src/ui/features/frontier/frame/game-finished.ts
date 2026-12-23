import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART, part } from "./frame-marks";

export interface FinishedView {
  open: boolean;
  press: () => void;
}

export const finishedPill = (look: HudLook, { open, press }: FinishedView): UiBox =>
  kitOf(look).chip(words.topBar.gameFinished, {
    pill: true,
    iconUrl: iconUrl("victory"),
    label: words.topBar.gameFinished,
    press,
    expanded: open,
    attributes: HUD_PART,
  });

export const finishedCard = (
  look: HudLook,
  { seeResults, close }: { seeResults: () => void; close: () => void },
): UiBox => {
  const kit = kitOf(look);
  return column(
    [
      kit.panel({
        face: "panel",
        section: true,
        pad: [14, 14, 14, 14],
        attributes: HUD_PART,
        body: [
          column(
            [
              text(words.topBar.gameEnded, look.type.title, look.tone.ink),
              kit.button(words.topBar.seeResults, seeResults, { kind: "primary" }),
            ],
            { gap: 12, align: "start" },
          ),
        ],
      }),
    ],
    {
      element: part({
        tag: "div",
        label: words.topBar.gameFinished,
        layer: { modal: false, close, closesOutside: true },
      }),
    },
  );
};
