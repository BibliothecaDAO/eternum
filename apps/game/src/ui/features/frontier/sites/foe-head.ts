import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";

interface Foe {
  name: string;
  kind?: UiNode | false;
  under: UiChildren;
  more: { label: string; open: () => void };
}

export const foeHead = ({ name, kind, under, more }: Foe, width: number, look: HudLook): UiBox =>
  row(
    [
      column(
        [
          row(
            [
              text(name, look.windowTitle(width), look.tone.ink, { element: { tag: "h2" }, lines: 1, shrink: true }),
              kind,
            ],
            { gap: 8, align: "center" },
          ),
          row(under, { gap: 8, align: "center" }),
        ],
        { gap: 2, grow: 1 },
      ),
      kitOf(look).iconButton(more.label, iconUrl("help"), more.open, { size: "small" }),
    ],
    { gap: 8, grow: 1, align: "center" },
  );
