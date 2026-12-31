import { HUD_SHEET } from "@/tokens";
import type { MatchPage } from "../../game-ui/frame-places";
import type { FigureRoll } from "../figure-roll";
import type { UiLook } from "../ui-look";
import { colorOf, stack, type UiBox, type UiElement, type UiMove } from "../ui-node";
import { courtArt } from "./court";

export const revealAt = (
  roll: Pick<FigureRoll, "shown" | "isStill">,
  index: number,
  width: number,
  height: number,
): UiMove => {
  const left = roll.isStill() ? 0 : 1 - (roll.shown(`opening-${index}`) ?? 0);
  const scale = 1 - 0.15 * left;
  return { x: (width * (1 - scale)) / 2, y: (height * (1 - scale)) / 2 + 32 * left, scale, strength: 1 - left };
};

export const eventStageOf = (look: UiLook) => ({
  revealAt,
  eventStage: (
    page: MatchPage,
    frame: (size: { width: number; maxHeight: number; iconUrl: string }, inside: number) => UiBox,
    layer: Pick<NonNullable<UiElement["layer"]>, "close" | "back">,
  ): UiBox => {
    const width = Math.min(780, page.width - 24);
    const maxHeight = page.height - page.headInset - page.footInset - 24;
    const dialog = frame({ iconUrl: courtArt.SUN, width, maxHeight }, width - 2 * look.skin.window.inside);
    return stack([dialog], {
      width: page.width,
      height: page.height,
      pad: [page.headInset, 0, page.footInset, 0],
      justify: "center",
      align: "center",
      paint: { fill: colorOf(HUD_SHEET.night, 0.78) },
      element: { tag: "div", layer: { modal: true, ...layer } },
    });
  },
});
