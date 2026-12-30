import type { UiLook } from "../ui-look";
import { image, type UiColor, type UiImage } from "../ui-node";
import { cssOf } from "./drawn";
import { drawnUrl } from "../../utils/drawn-url";

export const CHEVRON_SIDE = 22;
const POINTS = {
  up: "M5 14l6-6 6 6",
  down: "M5 8l6 6 6-6",
  left: "M14 5l-6 6 6 6",
  right: "M8 5l6 6-6 6",
} as const;

const chevron = (points: keyof typeof POINTS, stroke: string): UiImage =>
  image(
    drawnUrl(
      CHEVRON_SIDE,
      CHEVRON_SIDE,
      `<path d='${POINTS[points]}' fill='none' stroke='${stroke}' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/>`,
    ),
    CHEVRON_SIDE,
    { sign: true },
  );

export const chevronOf =
  (look: UiLook) =>
  (points: keyof typeof POINTS): UiImage =>
    chevron(points, look.skin.tone.gold);

const TURN_SIDE = 10;
const TURNS = { "▲": "M5 2.5l4 5h-8z", "▾": "M5 7.5l4-5h-8z" } as const;

export const turnSign = (turns: keyof typeof TURNS | keyof typeof POINTS, tint: UiColor): UiImage =>
  turns !== "▲" && turns !== "▾"
    ? chevron(turns, cssOf(tint))
    : image(drawnUrl(TURN_SIDE, TURN_SIDE, `<path d='${TURNS[turns]}' fill='${cssOf(tint)}'/>`), TURN_SIDE, {
        sign: true,
      });
