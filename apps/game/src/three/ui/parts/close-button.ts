import { FINGER_PRESS, type UiLook } from "../ui-look";
import { row, type UiBox } from "../ui-node";

const HEIGHT = 40;

export const closeButton = ({ close: drawn }: UiLook, label: string, close: () => void): UiBox => {
  const { width, height } = drawn.rest.face;
  const mist = { tint: "surface", on: "button" } as const;
  return row([], {
    width: Math.round((HEIGHT * width) / height),
    height: HEIGHT,
    leastPress: FINGER_PRESS,
    paint: { rendered: drawn.rest, pressed: { rendered: drawn.pressed }, mist },
    hover: { rendered: drawn.hover, mist },
    element: { tag: "button", label, press: close },
  });
};
