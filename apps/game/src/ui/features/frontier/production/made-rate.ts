import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { image, row, text, type UiBox, type UiTextStyle } from "@/three/ui/ui-node";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";

import { type BaneCut, cutFigure } from "../frame/bane-cut";

export const madeRate = (
  { icon, rate }: { icon: IconMeaning; rate: string },
  bane: BaneCut | null,
  style: UiTextStyle,
  look: HudLook,
): UiBox =>
  row(
    [
      bane ? cutFigure(look, rate, style, bane) : text(rate, style, look.tone.good, { lines: 1 }),
      image(courtIcon(icon), style.line),
    ],
    { gap: 4, align: "center" },
  );
