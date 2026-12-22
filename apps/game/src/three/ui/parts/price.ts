import type { UiLook } from "../ui-look";
import { image, row, text, type UiBox } from "../ui-node";

interface PriceAmount {
  iconUrl: string;
  value: string;
  label: string;
  short?: string;
}

export interface PriceOptions {
  amounts: readonly PriceAmount[];
  label?: string;
}

const ICON_SIZE = 20;

export const priceOf =
  ({ type, tone }: UiLook) =>
  ({ amounts, label }: PriceOptions): UiBox =>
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
        gap: 10,
        align: "center",
        element: label === undefined ? undefined : { tag: "div", label, attributes: { role: "group" } },
      },
    );
