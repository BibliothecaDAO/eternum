import type { UiLook } from "../ui-look";
import { column, image, row, type UiBox, type UiColor } from "../ui-node";
import { cssOf, drawnUrl } from "./drawn";

export interface SwitchOptions {
  label: string;
  on: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
  face?: "switch" | "check";
}

const CHECK_SIZE = 18;
const TICK_SIZE = 12;

export const switchOf =
  (look: UiLook) =>
  ({ label, on, change, disabled = false, face = "switch" }: SwitchOptions): UiBox => {
    const { control } = look;
    const drawn = face === "switch" ? track(look, on, disabled) : check(look, on, disabled);
    return row([drawn], {
      height: control,
      align: "center",
      element: {
        tag: "button",
        label,
        voice: on ? "off" : "on",
        press: disabled ? undefined : () => change(!on),
        attributes: {
          role: face === "switch" ? "switch" : "checkbox",
          "aria-checked": String(on),
          ...(disabled && { disabled: "" }),
        },
      },
    });
  };

const track = ({ surface, disc, ...look }: UiLook, on: boolean, disabled: boolean): UiBox => {
  const { width, height, thumb } = look.switch;
  const inset = (height - thumb) / 2;
  const face = on ? surface.own : surface.well;
  return row([column([], { width: thumb, height: thumb, paint: disabled ? disc.add.off : disc.add.rest })], {
    width,
    height,
    pad: [inset, inset, inset, inset],
    justify: on ? "end" : "start",
    paint: disabled ? face.off : face.rest,
  });
};

const check = ({ tone, surface }: UiLook, on: boolean, disabled: boolean): UiBox => {
  const face = on ? surface.own : surface.well;
  return row([on && image(tickUrl(tone.ink), TICK_SIZE)], {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    align: "center",
    justify: "center",
    paint: disabled ? face.off : face.rest,
  });
};

export const tickUrl = (color: UiColor): string =>
  drawnUrl(
    TICK_SIZE,
    TICK_SIZE,
    `<path d='M2.5 6.5l2.5 2.5 4.5-5.5' fill='none' stroke='${cssOf(color)}' stroke-width='2' stroke-linecap='round'/>`,
  );
