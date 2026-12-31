import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiTint } from "@/three/ui/ui-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";

import { HUD_PART } from "../frame/frame-marks";

const ROOM = 10;

interface QuestPanel {
  close?: () => void;
  label: string;
  attributes: Readonly<Record<string, string>>;
  body: UiChildren;
}

export const questBodyWidth = (look: HudLook, width: number): number => width - (look.frame.sheet + ROOM) * 2;

export const questPanel = (panel: QuestPanel, look: HudLook, width: number): UiBox => {
  const { label, close, attributes, body } = panel;
  const kit = kitOf(look);
  return kit.panel({
    face: "bare",
    width,
    section: true,
    gap: 6,
    pad: [ROOM, ROOM, ROOM, ROOM],
    label,
    layer: close && { modal: false, close, closesOutside: !look.phone },
    attributes: { ...HUD_PART, ...attributes },
    body,
  });
};

export const questDone = (label: string, look: HudLook, tint: UiTint = "good"): UiBox =>
  row([kitOf(look).badge({ iconUrl: courtIcon("check"), label, tint, size: "large" })], {
    element: { tag: "span", attributes: { "data-quest-check": "" } },
  });

export const questLine = (parts: UiChildren, close?: () => void, end?: UiNode): UiBox =>
  row(
    [
      row(parts, {
        gap: 6,
        align: "center",
        grow: 1,
        element: { tag: "span", dragDown: close, attributes: { "data-quest-objective": "" } },
      }),
      end,
    ],
    { gap: 8, align: "center" },
  );
