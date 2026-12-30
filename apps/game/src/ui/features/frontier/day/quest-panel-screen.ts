import type { HudLook } from "@/three/ui/hud-look";
import type { UiTint } from "@/three/ui/ui-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { HUD_PART } from "../frame/frame-marks";

const WIDEST = 620;
const ROOM = 10;

interface QuestPanel {
  tint: UiTint;
  pictureUrl: string;
  close?: () => void;
  mark?: { url: string; label: string };
  kicker: string;
  title: string;
  label: string;
  controls: UiChildren;
  attributes: Readonly<Record<string, string>>;
  body: UiChildren;
}

export const questBodyWidth = (look: HudLook, width: number): number =>
  Math.min(WIDEST, width) - (look.frame.sheet + ROOM) * 2 - 30;

export const questPanel = (panel: QuestPanel, look: HudLook, width: number): UiBox => {
  const { tint, pictureUrl, mark, kicker, title, label, close, controls, attributes, body } = panel;
  const kit = kitOf(look);
  return kit.panel({
    face: "panel",
    width: Math.min(WIDEST, width),
    section: true,
    label,
    layer: close && { modal: false, close, closesOutside: !look.phone },
    attributes: { ...HUD_PART, ...attributes },
    body: [
      kit.banner({
        title,
        eyebrow: kicker,
        artUrl: pictureUrl,
        painting: "season-citadel",
        width: Math.min(WIDEST, width),
        height: look.phone ? 84 : 96,
        closing: close && { label: words.close, close },
      }),
      row(
        [
          mark && kit.mark({ iconUrl: mark.url, label: mark.label, size: 24, state: "open", tint }),
          column(body, { gap: look.phone ? 4 : 2, grow: 1 }),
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
