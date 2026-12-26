import type { UiLook } from "../ui-look";
import type { UiBox } from "../ui-node";
import { tileOf } from "../ui-tile";
import type { UiTile } from "../ui-tile-pen";

export const LIT_ICON = 1.3;

export const litPartOf =
  ({ surface }: UiLook) =>
  (inside: UiBox, cut?: UiTile["cut"]): UiBox => {
    const { fill, letters } = surface.light.chosen;
    return { ...inside, paint: { fill, letters, rendered: tileOf({ face: "lit", cut }, "rest") } };
  };
