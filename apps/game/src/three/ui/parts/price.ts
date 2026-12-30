import type { UiLook } from "../ui-look";
import { image, row, text, type UiBox, type UiTextStyle } from "../ui-node";
import { textWidth } from "../ui-type";
import { COMPUTER_CORNER, PHONE_CORNER } from "./place-corner";
import { outlinedIn } from "./outlined";

interface PriceAmount {
  iconUrl: string;
  value: string;
  label: string;
  short?: string;
}

interface PriceOptions {
  amounts: readonly PriceAmount[];
  label?: string;
  wraps?: boolean;
}

export interface PriceHolding extends Omit<PriceAmount, "short"> {
  link?: { href: string; press: () => void };
}

interface HoldingsOptions {
  holdings: readonly PriceHolding[];
  phone: boolean;
}

interface TagOptions {
  value: string;
  iconUrl?: string;
  state?: "owned" | "off";
  tag: { width: number; height: 46 | 38 | 34 };
}

const ICON_SIZE = 20;
const TAG = { icon: 18, gap: 5, side: 10, largeFrom: 46 } as const;
const HELD = {
  phone: { height: PHONE_CORNER.height, icon: 18, letters: 14, gap: 4, side: 4 },
  desktop: { height: COMPUTER_CORNER.height, icon: 22, letters: 15, gap: 6, side: 8 },
} as const;

export const priceOf = (look: UiLook) => {
  const { type, tone, surface } = look;

  const asked = ({ amounts, label, wraps = false }: PriceOptions): UiBox =>
    row(
      amounts.map(({ iconUrl, value, label: spoken, short }) =>
        row(
          [
            image(iconUrl, ICON_SIZE),
            text(value, type.strong, short === undefined ? tone.gold : tone.bad, { lines: 1 }),
          ],
          {
            key: spoken,
            gap: 4,
            align: "center",
            element: {
              tag: "span",
              label: [value, spoken, short].filter(Boolean).join(" "),
              attributes: { role: "img" },
            },
          },
        ),
      ),
      {
        gap: wraps ? 6 : 10,
        align: "center",
        wrap: wraps,
        justify: wraps ? "center" : undefined,
        element: label === undefined ? undefined : { tag: "div", label, attributes: { role: "group" } },
      },
    );

  const held = ({ holdings, phone }: HoldingsOptions): UiBox => {
    const { height, icon, letters, gap, side } = HELD[phone ? "phone" : "desktop"];
    const figures: UiTextStyle = { ...type.strong, size: letters, line: Math.round(letters * 1.25) };
    const holding = ({ iconUrl, value, label, link }: PriceHolding): UiBox =>
      row([image(iconUrl, icon), text(value, outlinedIn(look)(figures), tone.ink, { lines: 1 })], {
        key: label,
        height,
        gap,
        align: "center",
        pad: [0, side, 0, side],
        hover: link && look.bare.hover,
        element: link
          ? { tag: "a", ...link, voice: "click", label: `${value} ${label}` }
          : { tag: "span", label: `${value} ${label}`, attributes: { role: "img" } },
      });
    return row(holdings.map(holding), {
      height,
      gap: 2,
      align: "center",
    });
  };

  const onTag = ({ value, iconUrl, state, tag: { width, height } }: TagOptions): UiBox => {
    const plate = state === "owned" ? surface.secondary.rest : surface.primary.rest;
    const letters = height >= TAG.largeFrom ? type.strongLarge : type.strong;
    const icon = iconUrl === undefined ? 0 : TAG.icon + TAG.gap;
    const whole = Math.ceil(icon + textWidth(value, letters)) + 2 * TAG.side;
    return row(
      [
        iconUrl !== undefined && image(iconUrl, TAG.icon),
        text(value, letters, state === "off" ? tone.muted : state === "owned" ? tone.ink : tone.dark, { lines: 1 }),
      ],
      {
        width: Math.max(width, whole),
        height,
        gap: TAG.gap,
        pad: [0, TAG.side, 0, TAG.side],
        align: "center",
        justify: "center",
        paint: state === "off" ? undefined : { ...plate, pressed: undefined },
      },
    );
  };

  return (options: PriceOptions | HoldingsOptions | TagOptions): UiBox => {
    if ("tag" in options) return onTag(options);
    return "holdings" in options ? held(options) : asked(options);
  };
};
