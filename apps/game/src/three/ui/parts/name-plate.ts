import { titled, type UiLook } from "../ui-look";
import { column, row, text, type UiBox, type UiNode } from "../ui-node";
import { textWidth } from "../ui-type";
import { plateOf } from "./plate";

export interface NamePlateOptions {
  name: string;
  line: string;
  portraitUrl: string | null;
  plate: { width: number; phone: boolean };
  href: string;
  press: () => void;
}

const SIZES = {
  phone: { height: 52, portrait: 36, letters: 17, line: 12, gap: 7, pad: [0, 16, 0, 22] },
  desktop: { height: 64, portrait: 46, letters: 23, line: 13, gap: 10, pad: [0, 16, 0, 28] },
} as const;
const LEAST_LETTERS = 13;

type Portrait = (url: string | null, own: boolean, size?: number) => UiNode;

export const namePlateOf =
  (look: UiLook, portrait: Portrait) =>
  ({ name, line, portraitUrl, plate, href, press }: NamePlateOptions): UiBox => {
    const { type, tone } = look;
    const { width, phone } = plate;
    const { height, portrait: face, letters, line: lineSize, gap, pad } = SIZES[phone ? "phone" : "desktop"];
    const usual = { ...titled(type.strong), size: letters };
    const room = width - pad[1] - pad[3] - face - gap;
    const fitting = Math.floor((letters * room) / Math.max(1, textWidth(name, usual)));
    const size = Math.max(LEAST_LETTERS, Math.min(letters, fitting));
    return plateOf(look)(
      row(
        [
          portrait(portraitUrl, true, face),
          column(
            [
              text(name, { ...usual, size, line: Math.round(size * 1.3) }, tone.ink, {
                lines: 1,
                shrink: true,
                writtenByPlayer: true,
              }),
              text(line, { ...type.labelStrong, size: lineSize, line: lineSize + 4 }, tone.muted, { lines: 1 }),
            ],
            { shrink: true },
          ),
        ],
        {
          width,
          height,
          gap,
          align: "center",
          pad,
          element: { tag: "a", href, press, voice: "click", label: `${name}, ${line}` },
        },
      ),
      { face: "button" },
    );
  };
