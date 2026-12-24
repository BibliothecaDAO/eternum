import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

interface LowFight {
  label: string;
  name: string;
  kind?: UiNode | false;
  under: UiChildren;
  more?: { label: string; open: () => void };
  body: UiChildren;
  note: UiNode | undefined;
  actions: UiChildren | undefined;
  attributes: Record<string, string>;
  close: () => void;
}

export const lowFightCard = (fight: LowFight, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: { spoken: fight.label },
    cue: [foeHead(fight, width, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: fight.close },
    width,
    maxHeight: height,
    attributes: fight.attributes,
    body: [column(fight.body, { gap: 8 })],
    note: fight.note,
    actions: fight.actions,
  });

const foeHead = ({ name, kind, under, more }: LowFight, width: number, look: HudLook): UiBox =>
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
          under.some(Boolean) && row(under, { gap: 8, align: "center" }),
        ],
        { gap: 2, grow: 1 },
      ),
      more && kitOf(look).iconButton(more.label, iconUrl("help"), more.open, { size: "small" }),
    ],
    { gap: 8, grow: 1, align: "center" },
  );
