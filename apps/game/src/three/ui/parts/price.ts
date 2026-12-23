import type { UiLook } from "../ui-look";
import { image, row, text, type UiBox, type UiTextStyle } from "../ui-node";
import { overSceneOf } from "./over-scene";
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
  overScene: { phone: boolean };
  opens: { word?: string; href: string; press: () => void };
  addIconUrl?: string;
}

const ICON_SIZE = 20;
const HELD = {
  phone: { height: 52, icon: 22, letters: 16 },
  desktop: { height: 40, icon: 27, letters: 19 },
} as const;
const HELD_GAP = 5;
const ADD = { disc: 24, plus: 14 } as const;

export const priceOf = (look: UiLook) => {
  const { type, tone, disc } = look;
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
        gap: HELD_GAP,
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

  return (options: PriceOptions | HeldOptions): UiBox => ("overScene" in options ? held(options) : asked(options));
};
