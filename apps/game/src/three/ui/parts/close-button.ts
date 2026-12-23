import { CLOSE_PLATE } from "../../constants/kit-pictures";
import { row, type UiBox } from "../ui-node";

const HEIGHT = 45;

export const closeButton = (label: string, close: () => void): UiBox => {
  const mist = { tint: "surface", on: "button" } as const;
  return row([], {
    width: Math.round(HEIGHT * CLOSE_PLATE.wideness),
    height: HEIGHT,
    paint: { rendered: CLOSE_PLATE.rest, pressed: { rendered: CLOSE_PLATE.pressed }, mist },
    hover: { rendered: CLOSE_PLATE.pointed, mist },
    element: { tag: "button", label, press: close },
  });
};
