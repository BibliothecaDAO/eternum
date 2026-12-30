import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { rankedText } from "@/ui/design-system/kit/words";
import { rankedLine } from "@/ui/features/frontier/army/army-parts";
import type { OrderTip } from "@/ui/features/frontier/hud/order-tip";

const MOST_WIDTH = 320;

export const orderLineFace = (look: HudLook, { line, cost, warning }: OrderTip): UiBox => {
  const { type, tone } = look;
  const face: UiBox = {
    ...kitOf(look).tip({
      lines: [
        rankedLine(look, line, type.strong, tone.ink),
        cost && rankedLine(look, cost, type.label, tone.muted),
        warning && kitOf(look).notice({ face: "plain", tint: "bad", iconUrl: iconUrl("raid"), line: warning }),
      ],
      attributes: { "data-order-line": rankedText(line) },
    }),
    width: undefined,
    untouched: true,
  };
  return { ...face, width: sizeWithin(face, MOST_WIDTH).width };
};
