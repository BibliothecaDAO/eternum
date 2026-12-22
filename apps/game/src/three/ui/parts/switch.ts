import type { UiLook } from "../ui-look";
import { blend, column, fainter, image, row, type UiBox, type UiColor } from "../ui-node";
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
const DISABLED_STRENGTH = 0.45;

export const switchOf =
  (look: UiLook) =>
  ({ label, on, change, disabled = false, face = "switch" }: SwitchOptions): UiBox => {
    const { control } = look;
    const strength = disabled ? DISABLED_STRENGTH : 1;
    const drawn = face === "switch" ? track(look, on, strength) : check(look, on, strength);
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

const track = (look: UiLook, on: boolean, strength: number): UiBox => {
  const { width, height, thumb } = look.switch;
  const face = on ? look.switch.on : look.switch.off;
  const inset = (height - thumb) / 2;
  return row(
    [
      column([], {
        width: thumb,
        height: thumb,
        paint: { fill: blend(look.tone.ground, face.thumb, strength), radius: thumb / 2 },
      }),
    ],
    {
      width,
      height,
      pad: [inset, inset, inset, inset],
      justify: on ? "end" : "start",
      paint: {
        fill: fainter(face.fill, strength),
        border: fainter(face.border, strength),
        borderWidth: 1,
        radius: height / 2,
      },
    },
  );
};

const check = ({ tone, radius }: UiLook, on: boolean, strength: number): UiBox =>
  row([on && image(tickUrl(tone.dark), TICK_SIZE)], {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    align: "center",
    justify: "center",
    paint: {
      fill: fainter(on ? tone.accent : tone.well, strength),
      border: on ? undefined : fainter(tone.lineStrong, strength),
      borderWidth: 1,
      radius: radius.chip,
    },
  });

const tickUrl = (color: UiColor): string =>
  drawnUrl(
    TICK_SIZE,
    TICK_SIZE,
    `<path d='M2.5 6.5l2.5 2.5 4.5-5.5' fill='none' stroke='${cssOf(color)}' stroke-width='2' stroke-linecap='round'/>`,
  );
