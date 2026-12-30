import type { HudLook } from "@/three/ui/hud-look";
import type { UiTint } from "@/three/ui/ui-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, text, column, row, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART } from "../frame/frame-marks";

const WIDEST = 620;
const ROOM = 10;

interface QuestPanel {
  close?: () => void;
  mark?: { url: string; label: string };
  title: string;
  label: string;
  controls: UiChildren;
  attributes: Readonly<Record<string, string>>;
  body: UiChildren;
}

export const questBodyWidth = (look: HudLook, width: number): number =>
  Math.min(WIDEST, width) - (look.frame.sheet + ROOM) * 2 - 30;

export const questPanel = (panel: QuestPanel, look: HudLook, width: number): UiBox => {
  const { mark, title, label, close, controls, attributes, body } = panel;
  const kit = kitOf(look);
  return kit.panel({
    face: "panel",
    width: Math.min(WIDEST, width),
    section: true,
    label,
    layer: close && { modal: false, close, closesOutside: !look.phone },
    attributes: { ...HUD_PART, ...attributes },
    body: [
      row(
        [
          mark &&
            image(mark.url, 24, {
              bright: 2,
              element: { tag: "span", label: mark.label, tip: mark.label, attributes: { role: "img" } },
            }),
          column(
            [
              row(
                [
                  column([text(title, look.type.strong, look.tone.gold)], { grow: 1 }),
                  look.phone && close && questClose(close, look),
                ],
                { gap: 4, align: "center", element: { tag: "div", dragDown: close } },
              ),
              ...body,
            ],
            { gap: look.phone ? 4 : 2, grow: 1 },
          ),
          ...controls,
        ],
        { pad: [ROOM, ROOM, ROOM, ROOM], gap: 6, align: "center" },
      ),
    ],
  });
};

export const questClose = (close: () => void, look: HudLook): UiBox =>
  kitOf(look).iconButton(words.close, iconUrl("close"), close, { size: "small", kind: "quiet" });

export const questDone = (label: string, look: HudLook, tint: UiTint = "good"): UiBox =>
  row([kitOf(look).badge({ iconUrl: iconUrl("check"), label, tint, size: "large" })], {
    element: { tag: "span", attributes: { "data-quest-check": "" } },
  });

export const questLine = (parts: UiChildren, end?: UiNode): UiBox =>
  row(
    [
      row(parts, {
        gap: 6,
        align: "center",
        grow: 1,
        element: { tag: "span", attributes: { "data-quest-objective": "" } },
      }),
      end,
    ],
    { gap: 8, align: "center" },
  );
