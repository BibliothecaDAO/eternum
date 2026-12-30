import type { UiFace } from "../ui-faces";
import type { UiLook } from "../ui-look";
import type { UiBox, UiPaint } from "../ui-node";
import { tileOf } from "../ui-tile";
import type { UiTile } from "../ui-tile-pen";

export const LIT_ICON = 1.3;

const litPaint = ({ surface }: UiLook, cut?: UiTile["cut"]): UiPaint => {
  const { fill, letters } = surface.light.chosen;
  return { fill, letters, rendered: tileOf({ face: "lit", cut }, "rest") };
};

export const litPartOf =
  (look: UiLook) =>
  (inside: UiBox, cut?: UiTile["cut"]): UiBox => ({ ...inside, paint: litPaint(look, cut) });

export const litFace = (look: UiLook): UiFace => {
  const paint = litPaint(look);
  return { rest: paint, hover: paint, chosen: paint, off: paint };
};
