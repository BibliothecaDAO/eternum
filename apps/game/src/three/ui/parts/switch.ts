import type { UiLook } from "../ui-look";
import { image, row, type UiBox, type UiColor } from "../ui-node";
import { cssOf, drawnUrl } from "./drawn";

export interface SwitchOptions {
  label: string;
  on: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
  face?: "switch" | "check";
}

const SWITCH = { width: 46, height: 24, thumb: 16 } as const;
const FAINT = 0.5;
const CHECK_SIZE = 24;
const CHECK_TICK = "M7 12.5l3.5 3.5 6.5-7.5";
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

const track = ({ skin }: UiLook, on: boolean, disabled: boolean): UiBox => {
  const { ground, rim, thumb } = skin.switch[on ? "on" : "off"];
  const { width, height, thumb: side } = SWITCH;
  const inset = (height - side) / 2;
  const at = on ? width - inset - side : inset;
  const drawing = `<rect x='1' y='1' width='${width - 2}' height='${height - 2}' rx='6' fill='${ground}' stroke='${rim}' stroke-width='1.5'/><rect x='${at}' y='${inset}' width='${side}' height='${side}' rx='4' fill='${thumb}'/>`;
  return row([image(drawnUrl(width, height, drawing), width, { height, opacity: disabled ? FAINT : 1 })], {
    width,
    height,
  });
};

const check = ({ skin, tone }: UiLook, on: boolean, disabled: boolean): UiBox => {
  const { ground, rim } = skin.switch[on ? "on" : "off"];
  const drawing = `<path d='M7 2H17L22.5 12 17 22H7L1.5 12Z' fill='${ground}' stroke='${rim}' stroke-width='2'/>${on ? tickPath(tone.ink, CHECK_TICK, 2.5) : ""}`;
  return row([image(drawnUrl(CHECK_SIZE, CHECK_SIZE, drawing), CHECK_SIZE, { opacity: disabled ? FAINT : 1 })], {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
  });
};

const tickPath = (color: UiColor, line: string, width: number): string =>
  `<path d='${line}' fill='none' stroke='${cssOf(color)}' stroke-width='${width}' stroke-linecap='round'/>`;

export const tickUrl = (color: UiColor): string =>
  drawnUrl(TICK_SIZE, TICK_SIZE, tickPath(color, "M2.5 6.5l2.5 2.5 4.5-5.5", 2));
