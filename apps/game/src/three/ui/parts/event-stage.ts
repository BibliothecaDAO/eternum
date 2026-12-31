import design from "../../constants/kit/look.json";
import { drawnUrl } from "@/utils/svg";
import { HUD_SHEET } from "@/tokens";
import type { MatchPage } from "../../game-ui/frame-places";
import type { FigureRoll } from "../figure-roll";
import type { UiLook } from "../ui-look";
import { colorOf, column, image, row, stack, text, type UiBox, type UiElement, type UiMove } from "../ui-node";
import { courtArt, offerBanner } from "./court";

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
interface OpenStage {
  title: string;
  width: number;
  narrow: boolean;
  slide: number;
  closeButton: UiBox;
  context: UiBox;
  offers: UiBox;
  footer: UiBox;
  roll: FigureRoll;
  attributes: UiElement["attributes"];
}

const rule = drawnUrl(
  120,
  16,
  `<path fill="${design.court.metal.light}" d="M0 8L47 7L53 5L60 0L67 5L73 7L120 8L73 9L67 11L60 16L53 11L47 9ZM55 8L60 13L65 8L60 3Z" fill-rule="evenodd"/>`,
);

const headline = ({ title, width, narrow, closeButton }: OpenStage, { type, tone }: UiLook) => {
  const size = narrow ? 24 : 40;
  const line = image(rule, narrow ? 22 : 120, { height: narrow ? 8 : 16 });
  const letters = { ...type.heading, size, line: size + 8, spacing: narrow ? 1 : 2 };
  const heading = text(title, letters, tone.gold, { align: "center", shrink: true, leastSize: type.heading.size });
  return stack(
    [
      row([line, heading, line], { gap: 8, width: width - 80, justify: "center", align: "center" }),
      { ...closeButton, offset: [(width - closeButton.width!) / 2, 0] },
    ],
    { width, justify: "center", align: "center" },
  );
};

const staged = (page: MatchPage, stage: OpenStage, look: UiLook) => {
  const { title, width, narrow, context, offers, footer, roll, attributes } = stage;
  const share = (index: number) => (roll.isStill() ? 1 : (roll.shown(`opening-${index}`) ?? 0));
  const fade = (index: number) => () => ({ x: 0, y: 0, scale: 1, strength: share(index) });
  const gutter = stage.slide;
  const body = column(
    [
      column([headline(stage, look), context], { gap: 6, view: fade(0) }),
      offers,
      stack([footer], { justify: "center", view: fade(2) }),
    ],
    {
      width: width + 2 * gutter,
      gap: narrow ? 16 : 32,
      pad: [6, gutter, 6, gutter],
      scroll: { maxHeight: page.height - page.headInset - page.footInset - 20 },
      element: { tag: "section", label: title, attributes: { role: "dialog", tabindex: "-1", ...attributes } },
    },
  );
  return { body, backdrop: stageVeil(page, () => share(0)) };
};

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
        : staged(page, content, look);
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
  eventStage.offerBanner = offerBanner;
  return { revealAt, eventStage };
};
