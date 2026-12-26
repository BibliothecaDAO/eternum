import type { UiLook } from "../ui-look";
import { type UiPaint, withAlpha } from "../ui-node";

const STRIP = { dark: 0.72, radius: 6 } as const;

export const darkStrip = ({ tone }: UiLook): UiPaint => ({
  fill: withAlpha(tone.ground, STRIP.dark),
  radius: STRIP.radius,
});
