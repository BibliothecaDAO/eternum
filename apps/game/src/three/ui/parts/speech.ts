import { isCoarsePointer } from "@/utils/pointer";

import type { UiLook } from "../ui-look";
import { column, row, stack, type UiBox, type UiChildren, type UiElement } from "../ui-node";

interface QuoteOptions {
  told: UiChildren;
  strong?: boolean;
  press?: () => void;
}

interface SpeechOptions {
  key: string;
  said: UiBox;
  answer?: UiBox;
  lit?: boolean;
  press: () => void;
  showWhen?: string;
  attributes?: UiElement["attributes"];
}

const BAR = { width: 3, gap: 8, air: 2 } as const;
const AIR = 4;

export const speechOf = (look: UiLook) => {
  const wash = { fill: look.hover };

  const quote = ({ told, strong = false, press }: QuoteOptions): UiBox =>
    row(
      [
        column([], { width: BAR.width, paint: { fill: strong ? look.tone.gold : look.tone.lineStrong } }),
        row(told, { gap: 6, align: "center", grow: 1, shrink: true, pad: [BAR.air, 0, BAR.air, 0] }),
      ],
      {
        key: "quote",
        gap: BAR.gap,
        align: "stretch",
        ...(press && { hover: wash, element: { tag: "button", press } }),
      },
    );

  const speech = ({ key, said, answer, lit = false, press, showWhen, attributes }: SpeechOptions): UiBox =>
    stack(
      [
        said,
        answer &&
          !isCoarsePointer() && {
            ...answer,
            height: AIR * 2 + look.type.strong.line,
            offset: [0, -AIR],
            whenPointed: true,
          },
      ],
      {
        key,
        justify: "end",
        pad: [AIR, AIR, AIR, AIR],
        pointedInside: true,
        paint: lit ? wash : undefined,
        hover: wash,
        element: { tag: "li", press, attributes, showWhen },
      },
    );

  return { quote, speech };
};
