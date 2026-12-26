import { FINGER_PRESS, type UiLook } from "../ui-look";
import { column, row, type UiBox, type UiChildren } from "../ui-node";
import { chevronOf } from "./chevron";

interface Step {
  label: string;
  press: () => void;
}

export type PanelSteps = Readonly<Record<"left" | "right", Step>>;

export const stepsOf = (look: UiLook) => {
  const arrow = (side: keyof PanelSteps, { label, press }: Step): UiBox =>
    row([chevronOf(look)(side)], {
      width: FINGER_PRESS,
      height: FINGER_PRESS,
      align: "center",
      justify: "center",
      hover: look.bare.hover,
      element: { tag: "button", label, press, voice: "click", attributes: { "data-step": side } },
    });

  return (between: UiChildren, { left, right }: PanelSteps): UiBox =>
    row(
      [
        arrow("left", left),
        column(between, {
          align: "center",
          element: { tag: "div", attributes: { "aria-live": "polite", "data-stepped-to": "" } },
        }),
        arrow("right", right),
      ],
      { align: "center", justify: "between" },
    );
};
