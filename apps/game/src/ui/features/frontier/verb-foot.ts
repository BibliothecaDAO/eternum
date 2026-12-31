import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";
import type { Price } from "@/ui/design-system/kit/price-faces";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import type { Refusal } from "@/ui/design-system/kit/refusal";

import { pricesOf } from "./sites/site-card-screen";

interface Verb {
  word: string;
  prices: readonly (Price & { short?: boolean })[];
  refusal: Refusal | undefined;
  busy: string | undefined;
  press: () => void;
  beside?: { word: string; icon: IconMeaning; press: () => void };
}

const refusalLine = ({ reason }: Refusal, look: HudLook): UiBox =>
  kitOf(look).notice({ face: "plain", tint: "bad", line: reasonLine(reason) });

export const verbFoot = (
  { word, prices, refusal, busy, press, beside }: Verb,
  look: HudLook,
): { note: UiBox; actions: UiBox[] } => {
  const { button } = kitOf(look);
  const fix = refusal?.fix;
  return {
    note: refusal ? refusalLine(refusal, look) : row([pricesOf(prices, look)], { justify: "end" }),
    actions: [
      ...(beside ? [button(beside.word, beside.press, { iconUrl: courtIcon(beside.icon) })] : []),
      fix
        ? button(fix.word, fix.onFix, { iconUrl: fix.icon && courtIcon(fix.icon) })
        : button(word, press, {
            kind: "primary",
            disabled: refusal !== undefined || prices.some(({ short }) => short),
            busy,
          }),
    ],
  };
};
