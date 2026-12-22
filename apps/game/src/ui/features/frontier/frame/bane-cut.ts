import type { HudLook } from "@/three/ui/hud-look";
import { row, text, type UiBox, type UiNode, type UiTextStyle } from "@/three/ui/ui-node";

import type { useBaneToday } from "../day/bane-face";
import { art } from "./frame-marks";

type BaneToday = NonNullable<ReturnType<typeof useBaneToday>>;

export type BaneCut = Pick<BaneToday, "figure" | "line" | "mark" | "icon">;

export const cutOn = (today: BaneToday | null, figure: BaneCut["figure"]): BaneCut | undefined =>
  today?.figure === figure ? today : undefined;

export const cutFigure = (look: HudLook, value: string, style: UiTextStyle, { figure, line, mark }: BaneCut): UiBox => {
  const { bane } = look.tone;
  return row([text(value, style, bane), text(mark, look.type.badge, bane)], {
    gap: 2,
    align: "center",
    element: { tag: "span", label: `${value}, ${line}`, tip: line, attributes: { "data-bane-figure": figure } },
  });
};

export const cutLine = (look: HudLook, { figure, icon, line }: BaneCut): UiNode =>
  row([art(icon, 16), text(line, look.type.labelStrong, look.tone.bane, { shrink: true })], {
    gap: 6,
    align: "center",
    element: { tag: "p", attributes: { "data-bane-line": figure } },
  });
