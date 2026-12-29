import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import type { BoonToday } from "../day/boon-face";

import { HUD_PART } from "./frame-marks";
import { type DayView, dayPlate, questAttributes, type QuestView } from "./top-bar";

const PICTURE = 40;
const PIECE = { width: 124, gap: 4 } as const;
const TAG = { height: 22, side: 7 } as const;

const at = (node: UiBox, x: number, y: number): UiBox => ({ ...node, offset: [x, y] });

const nameTag = (look: HudLook, word: string, count?: string): UiBox =>
  kitOf(look).mapLabel.tag(
    [
      text(word, look.type.labelStrong, look.tone.ink, { lines: 1 }),
      count !== undefined && text(count, look.type.labelStrong, look.tone.gold, { lines: 1 }),
    ],
    { tint: "lineStrong", plate: "dark", height: TAG.height, sidePad: TAG.side },
  );

type Piece = Pick<Parameters<ReturnType<typeof kitOf>["panel"]>[0], "attributes"> & {
  key: string;
  label: string;
  tip?: string;
  press: () => void;
  width?: number;
};

const hungPiece = (look: HudLook, picture: UiNode, tag: UiBox, { attributes, ...door }: Piece): UiBox =>
  kitOf(look).panel({
    ...door,
    face: "hung",
    gap: PIECE.gap,
    align: "center",
    voice: "tab",
    attributes: { ...HUD_PART, ...attributes },
    body: [row([picture], { width: PICTURE, height: PICTURE, align: "center", justify: "center" }), tag],
  });

const boonPiece = (look: HudLook, boon: BoonToday, day: DayView) =>
  hungPiece(look, image(boon.iconUrl, 30), nameTag(look, boon.name), {
    key: `${boon.effect}-${boon.name}`,
    attributes: { "data-day-effect": boon.kind, "aria-expanded": String(day.open) },
    label: boon.line,
    tip: boon.line,
    press: day.press,
  });

const questPiece = (look: HudLook, quest: QuestView): UiBox => {
  const waits = quest.waits && at(kitOf(look).badge({ word: "1", label: quest.label }), 22, -8);
  const picture = stack([image(quest.iconUrl, 28), waits], { width: 28, height: 28 });
  return hungPiece(look, picture, nameTag(look, words.dayBanner.quest, quest.badge?.value), {
    key: "quest",
    label: quest.label,
    tip: quest.objective ?? quest.label,
    press: quest.press,
    width: PIECE.width,
    attributes: { ...questAttributes(quest), "aria-expanded": String(quest.open) },
  });
};

export const dayStand = (
  look: HudLook,
  { day, boons, quest }: { day: DayView; boons: readonly BoonToday[]; quest: QuestView | null },
): UiBox => {
  return column(
    [
      dayPlate(look, day, null),
      (boons.length > 0 || quest) &&
        row([...boons.map((boon) => boonPiece(look, boon, day)), quest && questPiece(look, quest)], {
          gap: 6,
          justify: "center",
        }),
    ],
    { align: "center", gap: 4 },
  );
};
