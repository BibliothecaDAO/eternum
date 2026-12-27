import type { UiLook } from "../ui-look";
import { image, type UiImage } from "../ui-node";
import { drawnUrl } from "./drawn";

export const CHEVRON_SIDE = 22;
const POINTS = {
  up: "M5 14l6-6 6 6",
  down: "M5 8l6 6 6-6",
  left: "M14 5l-6 6 6 6",
  right: "M8 5l6 6-6 6",
} as const;

export const chevronOf =
  (look: UiLook) =>
  (points: keyof typeof POINTS): UiImage =>
    image(
      drawnUrl(
        CHEVRON_SIDE,
        CHEVRON_SIDE,
        `<path d='${POINTS[points]}' fill='none' stroke='${look.skin.tone.gold}' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/>`,
      ),
      CHEVRON_SIDE,
      { sign: true },
    );
