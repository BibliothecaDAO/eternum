import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

export interface ClearingEntry {
  count: string;
  open: () => void;
}

export const clearingButton = ({ count, open }: ClearingEntry, look: HudLook) =>
  kitOf(look).panel({
    face: "button",
    label: words.clearing.name,
    attributes: { "aria-description": count },
    press: open,
    voice: "click",
    grow: 1,
    height: look.control,
    pad: [0, 12, 0, 12],
    align: "center",
    justify: "center",
    body: [
      row(
        [
          image(iconUrl("pasture"), 24),
          column([
            text(words.clearing.name, look.type.labelStrong, look.tone.ink),
            text(count, look.type.label, look.tone.gold),
          ]),
        ],
        { align: "center", gap: 6 },
      ),
    ],
  });
