import { sizeWithin } from "../ui-layout";
import { FINGER_PRESS, type UiLook } from "../ui-look";
import { image, row, text, type UiBox, type UiTextStyle } from "../ui-node";
import { textWidth } from "../ui-type";
import { plateOf } from "./plate";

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

interface HeldOptions extends Omit<PriceAmount, "short"> {
  held: { phone: boolean };
  add?: { word: string; href: string; iconUrl: string; press: () => void };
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
  phone: { height: 40, icon: 25, letters: 16, gap: 3, side: 7, least: 0, add: 24, plus: 13 },
  desktop: { height: 52, icon: 33, letters: 19, gap: 8, side: 18, least: 122, add: 28, plus: 15 },
} as const;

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

  const held = ({ iconUrl, value, label, held: { phone }, add }: HeldOptions): UiBox => {
    const measures = HELD[phone ? "phone" : "desktop"];
    const { height, icon, letters, gap, side } = measures;
    const figures: UiTextStyle = { ...type.strong, size: letters, line: Math.round(letters * 1.25) };
    const pressable =
      add &&
      row([image(add.iconUrl, measures.plus)], {
        width: measures.add,
        height: measures.add,
        align: "center",
        justify: "center",
        leastPress: FINGER_PRESS,
        paint: disc.add.rest,
        hover: disc.add.hover,
        element: { tag: "a", href: add.href, press: add.press, voice: "click", label: add.word },
      });
    const figure = row([image(iconUrl, icon), text(value, figures, tone.ink, { lines: 1 })], {
      gap,
      align: "center",
      element: { tag: "span", label: `${value} ${label}`, attributes: { role: "img" } },
    });
    const wanted = sizeWithin(row([figure, pressable], { gap, pad: [0, side, 0, side] }), Infinity).width;
    return plateOf(look)(
      row([figure, pressable], {
        key: label,
        width: Math.max(measures.least, Math.ceil(wanted)),
        height,
        gap,
        align: "center",
        justify: "center",
      }),
      { face: "well" },
    );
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

  return (options: PriceOptions | HeldOptions | TagOptions): UiBox => {
    if ("tag" in options) return onTag(options);
    return "held" in options ? held(options) : asked(options);
  };
};
