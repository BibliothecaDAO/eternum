import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { fightPortrait } from "./fight-screen";

const PORTRAIT = 44;

interface LowFight {
  label: string;
  name: string;
  portrait: Parameters<typeof fightPortrait>[0];
  under: UiChildren;
  more?: { label: string; open: () => void };
  lines: UiChildren;
  result: UiNode | null;
  actions: UiChildren | undefined;
  attributes?: Record<string, string>;
  close: () => void;
}

export const isLowFight = (look: HudLook, verb: { kind: string } | null | undefined): boolean =>
  look.phone && verb?.kind === "attack";

export const lowFightCard = (fight: LowFight, { look, width, height }: FrameSpace): UiBox =>
  kitOf(look).frame({
    title: { spoken: fight.label },
    cue: [foeHead(fight, width, look)],
    closing: { label: words.close, iconUrl: iconUrl("close"), close: fight.close },
    width,
    maxHeight: height,
    attributes: fight.attributes,
    body: fight.lines,
    note: fight.result ?? undefined,
    actions: fight.actions,
  });

const foeHead = ({ name, portrait, under, more }: LowFight, width: number, look: HudLook): UiBox =>
  row(
    [
      fightPortrait(portrait, PORTRAIT, look, "foe"),
      column(
        [
          text(name, look.windowTitle(width), look.tone.ink, { element: { tag: "h2" }, lines: 1, shrink: true }),
          row(under, { gap: 8, align: "center" }),
        ],
        { gap: 4, grow: 1 },
      ),
      more && kitOf(look).iconButton(more.label, iconUrl("help"), more.open, { size: "small" }),
    ],
    { gap: 10, grow: 1, align: "center" },
  );
