import design from "../../constants/kit/look.json";
import { drawnUrl } from "@/utils/svg";
import { HUD_SHEET } from "@/tokens";
import type { MatchPage } from "../../game-ui/frame-places";
import type { FigureRoll } from "../figure-roll";
import type { UiLook } from "../ui-look";
import { colorOf, image, stack, type UiBox, type UiElement, type UiMove } from "../ui-node";
import { courtArt } from "./court";

const revealAt = (
  roll: Pick<FigureRoll, "shown" | "isStill">,
  index: number,
  width: number,
  height: number,
): UiMove => {
  const left = roll.isStill() ? 0 : 1 - (roll.shown(`opening-${index}`) ?? 0);
  const scale = 1 - 0.15 * left;
  return { x: (width * (1 - scale)) / 2, y: (height * (1 - scale)) / 2 + 32 * left, scale, strength: 1 - left };
};

type StageActions = Pick<NonNullable<UiElement["layer"]>, "close" | "back">;

type EventFrame = (size: { width: number; maxHeight: number; iconUrl: string }, inside: number) => UiBox;
type OpenStage = { body: UiBox; opening: () => number };

const stageVeil = (page: MatchPage, opening: () => number) => {
  const { width, height } = page;
  const veil = drawnUrl(
    240,
    (240 * height) / width,
    `<defs><radialGradient id="veil" r=".72"><stop stop-color="${design.court.glass.foot}" stop-opacity=".96"/><stop offset=".62" stop-color="${HUD_SHEET.night}" stop-opacity=".91"/><stop offset=".86" stop-color="${HUD_SHEET.night}" stop-opacity=".73"/><stop offset="1" stop-color="${HUD_SHEET.night}" stop-opacity=".92"/></radialGradient></defs><rect fill="url(#veil)" width="100%" height="100%"/>`,
  );
  return stack([image(veil, width, { height, fill: true })], {
    offset: [0, (page.footInset - page.headInset) / 2],
    silent: true,
    view: () => ({ x: 0, y: 0, scale: 1, strength: 0.7 + 0.3 * opening() }),
  });
};

export const eventStageOf = (look: UiLook) => {
  const framed = (page: MatchPage, frame: EventFrame) => {
    const width = Math.min(780, page.width - 24);
    const maxHeight = page.height - page.headInset - page.footInset - 24;
    return frame({ iconUrl: courtArt.SUN, width, maxHeight }, width - 2 * look.skin.window.inside);
  };

  const eventStage = (page: MatchPage, content: EventFrame | OpenStage, layer: StageActions): UiBox => {
    const { body, backdrop } =
      typeof content === "function"
        ? { body: framed(page, content), backdrop: undefined }
        : { body: content.body, backdrop: stageVeil(page, content.opening) };
    return stack(backdrop ? [backdrop, body] : [body], {
      width: page.width,
      height: page.height,
      pad: [page.headInset, 0, page.footInset, 0],
      justify: "center",
      align: "center",
      paint: backdrop ? undefined : { fill: colorOf(HUD_SHEET.night, 0.78) },
      element: { tag: "div", layer: { modal: true, ...layer } },
    });
  };
  return { revealAt, eventStage };
};
