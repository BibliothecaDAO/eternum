import type { UiFace } from "../ui-faces";
import type { UiLook } from "../ui-look";
import { column, row, type UiBox, type UiChildren, type UiPaint, withAlpha } from "../ui-node";

const STRENGTH = 0.45;
const EDGE = 2;

const foldPaint = ({ tone }: UiLook): UiPaint => ({ fill: withAlpha(tone.well, STRENGTH) });

export const foldFace = (look: UiLook): UiFace => {
  const paint = foldPaint(look);
  return { rest: paint, hover: paint, chosen: paint, off: paint };
};

export const foldOf = (look: UiLook) => {
  const foldBody = (body: UiChildren): UiBox =>
    row(
      [
        column([], { width: EDGE, paint: { fill: look.tone.gold } }),
        column(body, { gap: 6, pad: [8, 14, 12, 14], grow: 1 }),
      ],
      { align: "stretch", paint: foldPaint(look) },
    );

  return { foldBody };
};
