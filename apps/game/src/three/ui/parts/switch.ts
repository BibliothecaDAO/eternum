import type { UiLook } from "../ui-look";
import { image, row, type UiBox, type UiColor } from "../ui-node";
import { UI_SKIN } from "../ui-skin";
import { cssOf, drawnUrl } from "./drawn";

export interface SwitchOptions {
  label: string;
  on: boolean;
  change: (on: boolean) => void;
  disabled?: boolean;
  face?: "switch" | "check";
}

const SWITCH = { width: 64, height: 32, thumbAt: 18 } as const;
const FAINT = 0.5;
const CHECK_SIZE = 18;
const TICK_SIZE = 12;

export const switchOf =
  (look: UiLook) =>
  ({ label, on, change, disabled = false, face = "switch" }: SwitchOptions): UiBox => {
    const { control } = look;
    const drawn = face === "switch" ? track(on, disabled) : check(look, on, disabled);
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

const track = (on: boolean, disabled: boolean): UiBox => {
  const { ground, rim, thumb } = UI_SKIN.switch[on ? "on" : "off"];
  const middle = on ? SWITCH.width - SWITCH.thumbAt : SWITCH.thumbAt;
  const drawing = `<path d='M10 1.5H54L62.5 16 54 30.5H10L1.5 16Z' fill='${ground}' stroke='${rim}' stroke-width='2'/><path d='M${middle - 6} 6h12l6 10-6 10h-12l-6-10Z' fill='${thumb}' stroke='${UI_SKIN.switch.edge}' stroke-width='1.5'/>`;
  const { width, height } = SWITCH;
  return row([image(drawnUrl(width, height, drawing), width, { height, opacity: disabled ? FAINT : 1 })], {
    width,
    height,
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
