import type { UiLook } from "../ui-look";
import { image, row, text, type UiBox, type UiTextStyle } from "../ui-node";
import { overSceneOf } from "./over-scene";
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
  overScene: { phone: boolean; narrow?: boolean };
  opens: { word?: string; href: string; press: () => void };
  addIconUrl?: string;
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
  phone: { height: 52, icon: 22, letters: 16 },
  desktop: { height: 40, icon: 27, letters: 19 },
} as const;
const HELD_GAP = { usual: 5, narrow: 2 } as const;
const ADD = { disc: 24, plus: 14 } as const;

export const priceOf = (look: UiLook) => {
  const { type, tone, disc, surface } = look;
  const { outlined } = overSceneOf(look);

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

  const held = ({ iconUrl, value, label, overScene, opens, addIconUrl }: HeldOptions): UiBox => {
    const { height, icon, letters } = HELD[overScene.phone ? "phone" : "desktop"];
    const figures: UiTextStyle = outlined({ ...type.strong, size: letters, line: Math.round(letters * 1.25) });
    const add =
      addIconUrl !== undefined &&
      row([image(addIconUrl, ADD.plus)], {
        width: ADD.disc,
        height: ADD.disc,
        align: "center",
        justify: "center",
        paint: disc.button.rest,
      });
    return plateOf(look)(
      row([image(iconUrl, icon), text(value, figures, tone.ink, { lines: 1 }), add], {
        key: label,
        gap: HELD_GAP[overScene.narrow ? "narrow" : "usual"],
        height,
        align: "center",
        element: {
          tag: "a",
          href: opens.href,
          press: opens.press,
          voice: "click",
          label: [`${value} ${label}`, opens.word].filter(Boolean).join(", "),
        },
      }),
      { face: "bare" },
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
    return "overScene" in options ? held(options) : asked(options);
  };
};
