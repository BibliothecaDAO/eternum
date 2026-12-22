import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { art, part } from "./frame-marks";

const PILL_HEIGHT = 32;

export interface FinishedView {
  open: boolean;
  press: () => void;
}

export const finishedPill = (look: HudLook, { open, press }: FinishedView): UiBox =>
  kitOf(look).plate(
    row([art("victory", 14), text(words.topBar.gameFinished, look.type.strong, look.tone.ink, { lines: 1 })], {
      height: PILL_HEIGHT,
      gap: 6,
      pad: [0, 12, 0, 12],
      align: "center",
      element: part({
        tag: "button",
        label: words.topBar.gameFinished,
        press,
        attributes: { "aria-expanded": String(open) },
      }),
    }),
    { corner: "control", chosen: open },
  );

export const finishedCard = (
  look: HudLook,
  { seeResults, close }: { seeResults: () => void; close: () => void },
): UiBox => {
  const kit = kitOf(look);
  return column(
    [
      kit.panel({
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
