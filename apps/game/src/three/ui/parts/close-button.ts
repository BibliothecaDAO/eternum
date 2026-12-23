import { kitPiece } from "../../constants/kit-pictures";
import { row, type UiBox } from "../ui-node";

const HEIGHT = 45;
const CLOSE = kitPiece("close");
const { width: WIDE, height: HIGH } = CLOSE.rest.face;

export const closeButton = (label: string, close: () => void): UiBox => {
  const mist = { tint: "surface", on: "button" } as const;
  return row([], {
    width: Math.round((HEIGHT * WIDE) / HIGH),
    height: HEIGHT,
    paint: { rendered: CLOSE.rest, pressed: { rendered: CLOSE.pressed }, mist },
    hover: { rendered: CLOSE.hover, mist },
    element: { tag: "button", label, press: close },
  });
};
