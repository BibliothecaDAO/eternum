import { FINGER_PRESS, type UiLook } from "../ui-look";
import { row, type UiBox } from "../ui-node";

const SIDE = 40;

export const closeButton = ({ close: drawn }: UiLook, label: string, close: () => void): UiBox => {
  const mist = { tint: "surface", on: "button" } as const;
  return row([], {
    width: SIDE,
    height: SIDE,
    leastPress: FINGER_PRESS,
    paint: { rendered: drawn.rest, pressed: { rendered: drawn.pressed }, mist },
    hover: { rendered: drawn.hover, mist },
    element: { tag: "button", label, press: close },
  });
};
