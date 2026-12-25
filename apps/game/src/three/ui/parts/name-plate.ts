import { type GloryTier, gloryTierName } from "@bibliothecadao/types";

import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox } from "../ui-node";
import { plateOf } from "./plate";
import { rankedFace } from "./ranked-face";
import { smallestNameWidth, wholeNameOf } from "./whole-name";

export interface NamePlateOptions {
  name: string;
  portraitUrl: string | null;
  tier: GloryTier | undefined;
  line: string;
  plate: { phone: boolean; most: number };
  chosen?: boolean;
  href: string;
  press: () => void;
}

const SIZES = {
  phone: { width: 174, height: 58, face: 27, room: 54, unranked: 40, letters: 19, line: 13, gap: 4, side: 9 },
  narrow: { width: 150, height: 58, face: 24, room: 46, unranked: 36, letters: 18, line: 12, gap: 3, side: 7 },
  desktop: { width: 268, height: 76, face: 38, room: 76, unranked: 56, letters: 26, line: 15.5, gap: 8, side: 16 },
} as const;
const NARROW_UNDER = SIZES.phone.width;
const BLADES_LIFT = 3;

const sizeFor = ({ phone, most }: NamePlateOptions["plate"]) => {
  if (!phone) return SIZES.desktop;
  return most < NARROW_UNDER ? SIZES.narrow : SIZES.phone;
};

export const namePlateOf =
  (look: UiLook) =>
  ({ name, portraitUrl, tier, line, plate, chosen, href, press }: NamePlateOptions): UiBox => {
    const { type, tone } = look;
    const size = sizeFor(plate);
    const room = tier ? size.room : size.unranked;
    const besideTheName = size.side * 2 + room + size.gap;
    const wanted = besideTheName + smallestNameWidth(look, name);
    const width = Math.min(plate.most, Math.max(size.width, wanted));
    const under = { ...type.label, size: size.line, line: Math.round(size.line * 1.25) };
    return plateOf(look)(
      row(
        [
          rankedFace(look, portraitUrl, size.face, { rank: tier ?? "none", room, bladesLift: BLADES_LIFT }),
          column([
            wholeNameOf(look)({
              name,
              room: width - besideTheName,
              most: size.letters,
              tint: tone.ink,
              titled: true,
            }),
            text(line, under, tone.muted, { lines: 1 }),
          ]),
        ],
        {
          width,
          height: size.height,
          gap: size.gap,
          align: "center",
          pad: [0, size.side, 0, size.side],
          element: {
            tag: "a",
            href,
            press,
            voice: "click",
            label: [name, tier && gloryTierName(tier), line].filter(Boolean).join(", "),
            attributes: chosen ? { "aria-current": "page" } : undefined,
          },
        },
      ),
      { face: "button", chosen },
    );
  };
