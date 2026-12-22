import type { UiLook } from "../ui-look";
import { column, image, row, text, type UiBox } from "../ui-node";
import { plateOf } from "./plate";

interface SignpostOptions {
  key: string;
  crestUrl: string;
  name: string;
  line: string;
  chosen: boolean;
  press?: () => void;
}

const SIGN = { height: 60, crest: 46, shut: 0.6 };

export const signpostOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);

  return ({ key, crestUrl, name, line, chosen, press }: SignpostOptions): UiBox => {
    const isOpen = press !== undefined;
    const sign = row(
      [
        image(crestUrl, SIGN.crest, { grey: !isOpen, opacity: isOpen ? 1 : SIGN.shut }),
        column([
          text(name, type.heading, isOpen ? tone.gold : tone.muted, { lines: 1 }),
          text(line, type.label, isOpen ? tone.ink : tone.muted, { lines: 1 }),
        ]),
      ],
      {
        key,
        height: SIGN.height,
        gap: 8,
        pad: [0, 16, 0, 12],
        align: "center",
        element: isOpen
          ? {
              tag: "button",
              label: `${name}, ${line}`,
              voice: "click",
              attributes: { "aria-pressed": String(chosen) },
              press,
            }
          : { tag: "section", label: name },
      },
    );
    return plate(sign, { chosen: isOpen && chosen });
  };
};
