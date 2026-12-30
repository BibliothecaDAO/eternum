import { FINGER_PRESS, type UiLook } from "../ui-look";
import { row, type UiBox } from "../ui-node";

const SIDE = 40;

export const closeButton = ({ close: drawn }: UiLook, label: string, close: () => void): UiBox =>
  row([], {
    width: SIDE,
    height: SIDE,
    leastPress: FINGER_PRESS,
    paint: { rendered: drawn.rest, pressed: { rendered: drawn.pressed } },
    hover: { rendered: drawn.hover },
    element: { tag: "button", label, press: close },
  });
