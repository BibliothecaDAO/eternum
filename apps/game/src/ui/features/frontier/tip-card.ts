import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren, type UiElement, type UiNode } from "@/three/ui/ui-node";

const TIP_CARD_WIDTH = 240;

export const tipCard = (look: HudLook, lines: UiChildren, attributes?: UiElement["attributes"]): UiBox =>
  kitOf(look).plate(
    column(lines, {
      width: TIP_CARD_WIDTH,
      gap: 4,
      pad: [8, 8, 8, 8],
      element: { tag: "span", attributes: { role: "tooltip", ...attributes } },
    }),
  );

export const infoButton = (look: HudLook, label: string, tip: UiNode): UiBox =>
  kitOf(look).mark({
    sign: "i",
    label,
    size: 20,
    state: "open",
    tint: "muted",
    rim: "lineStrong",
    tip,
    press: () => {},
  });
