import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, row, text, type UiBox, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";

import type { BoonToday } from "../day/boon-face";

export type BaneCut = Pick<BoonToday, "kind" | "line" | "mark" | "iconUrl">;

export const cutFigure = (look: HudLook, value: string, style: UiTextStyle, { kind, line, mark }: BaneCut): UiBox => {
  const { bane } = look.tone;
  return row([text(value, style, bane), kitOf(look).turnSign(mark, bane)], {
    gap: 2,
    align: "center",
    element: {
      tag: "span",
      label: `${value}, ${line}`,
      tip: line,
      attributes: { "data-bane-figure": kind, "data-bane-sign": mark },
    },
  });
};

export const cutLine = (look: HudLook, { kind, iconUrl, line }: BaneCut): UiNode =>
  row([image(iconUrl, 16), text(line, look.type.labelStrong, look.tone.bane, { shrink: true })], {
    gap: 6,
    align: "center",
    element: { tag: "p", attributes: { "data-bane-line": kind } },
  });
