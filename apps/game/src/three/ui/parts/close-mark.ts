import type { UiLook } from "../ui-look";
import { image, row, type UiBox, type UiClosing } from "../ui-node";

const CROSS = 22;

export const closeMarkOf =
  ({ control, disc }: UiLook) =>
  ({ label, iconUrl, close }: UiClosing): UiBox =>
    row([image(iconUrl, CROSS)], {
      width: control,
      height: control,
      align: "center",
      justify: "center",
      paint: disc.button.rest,
      hover: disc.button.hover,
      element: { tag: "button", label, press: close },
    });
