import { type GloryTier, gloryTierName } from "@bibliothecadao/types";

import type { UiLook } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, type UiText } from "../ui-node";
import { plateOf } from "./plate";
import { rankedFace } from "./ranked-face";
import { wholeNameOf } from "./whole-name";

type WhoStands =
  | { portraitUrl: string | null; tier: GloryTier | undefined; line: string }
  | { arrowUrl: string; spoken: string };

export type NamePlateOptions = WhoStands & {
  name: string;
  plate: { width: number; phone: boolean };
  href: string;
  press: () => void;
};

const PLAYER = {
  phone: { face: 34, room: 64, letters: 20, air: 10, line: 12, gap: 6, pad: [0, 12, 0, 10] },
  desktop: { face: 41, room: 78, letters: 27, air: 12, line: 13, gap: 10, pad: [0, 12, 0, 18] },
} as const;
const WAY_BACK = {
  phone: { room: 24, letters: 17, air: 0, gap: 7, pad: [0, 16, 0, 22] },
  desktop: { room: 30, letters: 23, air: 0, gap: 10, pad: [0, 16, 0, 28] },
} as const;
const HEIGHT = { phone: 52, desktop: 64 } as const;
const BLADES_LIFT = 4;

export const namePlateOf =
  (look: UiLook) =>
  (options: NamePlateOptions): UiBox => {
    const { name, plate, href, press } = options;
    const { type, tone } = look;
    const { width, phone } = plate;
    const at = phone ? "phone" : "desktop";
    const wholeName = wholeNameOf(look);
    const plateRow = (
      { room, letters, air, gap, pad }: (typeof PLAYER | typeof WAY_BACK)["phone" | "desktop"],
      label: string,
      drawn: { sign: UiNode; under?: UiText; isTitle?: boolean },
    ) =>
      plateOf(look)(
        row(
          [
            drawn.sign,
            column([
              wholeName({
                name,
                room: width - pad[1] - pad[3] - room - gap,
                most: letters,
                air,
                tint: tone.ink,
                titled: true,
                element: drawn.isTitle ? { tag: "h1" } : undefined,
              }),
              drawn.under,
            ]),
          ],
          {
            width,
            height: HEIGHT[at],
            gap,
            align: "center",
            pad,
            element: { tag: "a", href, press, voice: "click", label },
          },
        ),
        { face: "button" },
      );
    if ("arrowUrl" in options)
      return plateRow(WAY_BACK[at], options.spoken, {
        sign: image(options.arrowUrl, WAY_BACK[at].room),
        isTitle: true,
      });
    const { face, room, line } = PLAYER[at];
    const spoken = [name, options.tier && gloryTierName(options.tier), options.line].filter(Boolean).join(", ");
    return plateRow(PLAYER[at], spoken, {
      sign: rankedFace(options.portraitUrl, face, { rank: options.tier ?? "none", room, bladesLift: BLADES_LIFT }),
      under: text(options.line, { ...type.labelStrong, size: line, line: line + 4 }, tone.muted, { lines: 1 }),
    });
  };
