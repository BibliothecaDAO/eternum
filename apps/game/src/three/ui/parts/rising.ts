import type { UiLook } from "../ui-look";
import { fainter, stack, text, type UiBox } from "../ui-node";

const ABOVE = 20;
const RISE = 14;
const APPEARS_BY = 0.1;
const FADES_FOR = 0.3;

const strengthAt = (share: number): number => Math.min(1, share / APPEARS_BY, (1 - share) / FADES_FOR);

export const risingOf =
  ({ type, tone }: UiLook) =>
  (figure: UiBox, amount: string, share: number): UiBox =>
    stack(
      [
        figure,
        text(amount, type.strong, fainter(tone.ink, strengthAt(share)), {
          offset: [0, -ABOVE - RISE * share],
          element: { tag: "span", attributes: { "aria-live": "polite" } },
        }),
      ],
      { key: figure.key, width: figure.width, height: figure.height, grow: figure.grow, justify: "end" },
    );
