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
  phone: { width: 166, height: 58, face: 24, room: 48, unranked: 40, letters: 17, line: 14, gap: 4, side: 0 },
  narrow: { width: 150, height: 58, face: 24, room: 46, unranked: 36, letters: 18, line: 12, gap: 4, side: 0 },
  desktop: { width: 230, height: 60, face: 29, room: 58, unranked: 44, letters: 21, line: 15, gap: 6, side: 12 },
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
            text(line, under, tone.gold, { lines: 1 }),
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
      { face: chosen ? "lit" : "bare", chosen },
    );
  };
