import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";

import type { BoonToday } from "../day/boon-face";

import { HUD_PART } from "./frame-marks";
import { CREST, TOOL_FOOT } from "@/three/game-ui/frame-places";
import { type DayView, type QuestView, dayPlate } from "./top-bar";

const PICTURE = 40;
const boonPiece = (look: HudLook, boon: BoonToday, day: DayView) => {
  const kit = kitOf(look);
  return kit.panel({
    face: "hung",
    gap: 4,
    align: "center",
    voice: "tab",
    body: [
      row([image(boon.iconUrl, 30)], { width: PICTURE, height: PICTURE, align: "center", justify: "center" }),
      kit.mapLabel.tag([text(boon.name, look.type.labelStrong, look.tone.ink, { lines: 1 })], {
        tint: "lineStrong",
        plate: "dark",
        height: 22,
        sidePad: 7,
      }),
    ],
    key: `${boon.effect}-${boon.name}`,
    attributes: { ...HUD_PART, "data-day-effect": boon.kind, "aria-expanded": String(day.open) },
    label: boon.line,
    tip: boon.line,
    press: day.press,
  });
};
export const dayStand = (
  look: HudLook,
  { day, boons, quest = null }: { day: DayView; quest?: QuestView | null; boons: readonly BoonToday[] },
): UiBox =>
  column(
    [
      dayPlate(look, day, quest),
      boons.length > 0 &&
        row(
          boons.map((boon) => boonPiece(look, boon, day)),
          { gap: 6, justify: "center" },
        ),
    ],
    { align: "center", gap: TOOL_FOOT - CREST.height + 4 },
  );
