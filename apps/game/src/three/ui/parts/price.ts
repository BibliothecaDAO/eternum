import { FINGER_PRESS, type UiLook } from "../ui-look";
import { image, row, text, type UiBox, type UiTextStyle, withAlpha } from "../ui-node";
import { textWidth } from "../ui-type";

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
  add?: { word: string; href: string; iconUrl: string; press: () => void };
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
  phone: { height: 32, icon: 20, letters: 14, gap: 4, side: 10, between: 12, add: 22, plus: 11 },
  desktop: { height: 34, icon: 22, letters: 15, gap: 6, side: 12, between: 18, add: 22, plus: 11 },
} as const;
const STRIP = { dark: 0.72, radius: 6 } as const;

export const priceOf = (look: UiLook) => {
  const { type, tone, disc, surface } = look;

  const asked = ({ amounts, label, wraps = false }: PriceOptions): UiBox =>
    row(
      amounts.map(({ iconUrl, value, label: spoken, short }) =>
        row(
          [
            image(iconUrl, ICON_SIZE),
            text(value, type.strong, short === undefined ? tone.ink : tone.bad, { lines: 1 }),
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
    const { height, icon, letters, gap, side, between, add: around, plus } = HELD[phone ? "phone" : "desktop"];
    const figures: UiTextStyle = { ...type.strong, size: letters, line: Math.round(letters * 1.25) };
    const more = ({ iconUrl, href, press, word }: NonNullable<PriceHolding["add"]>): UiBox =>
      row([image(iconUrl, plus)], {
        width: around,
        height: around,
        align: "center",
        justify: "center",
        leastPress: FINGER_PRESS,
        paint: disc.add.rest,
        hover: disc.add.hover,
        element: { tag: "a", href, press, voice: "click", label: word },
      });
    const holding = ({ iconUrl, value, label, add }: PriceHolding): UiBox =>
      row(
        [
          row([image(iconUrl, icon), text(value, figures, tone.ink, { lines: 1 })], {
            gap,
            align: "center",
            element: { tag: "span", label: `${value} ${label}`, attributes: { role: "img" } },
          }),
          add && more(add),
        ],
        { key: label, gap: gap + 2, align: "center" },
      );
    return row(holdings.map(holding), {
      height,
      gap: between,
      align: "center",
      pad: [0, side, 0, side],
      paint: { fill: withAlpha(tone.ground, STRIP.dark), radius: STRIP.radius },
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
        text(value, letters, state === "off" ? tone.muted : tone.ink, { lines: 1 }),
      ],
      {
        width: Math.max(width, whole),
        height,
        gap: TAG.gap,
        pad: [0, TAG.side, 0, TAG.side],
        align: "center",
        justify: "center",
        paint: state === "off" ? undefined : { ...plate, pressed: undefined, mist: undefined },
      },
    );
  };

  return (options: PriceOptions | HoldingsOptions | TagOptions): UiBox => {
    if ("tag" in options) return onTag(options);
    return "holdings" in options ? held(options) : asked(options);
  };
};
