import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import { markOf, type MarkOptions } from "./mark";
import { hexagonOf, type TroopSide } from "./map-label";
import { rankedFace, type RankedRing } from "./ranked-face";

type Corner = "topLeft" | "bottomLeft" | "bottomRight";

interface PortraitPress {
  press: () => void;
  label: string;
  chosen?: boolean;
  tip?: never;
}

interface PortraitTip {
  tip: NonNullable<MarkOptions["tip"]>;
  label: string;
  press?: never;
  chosen?: never;
}

interface PlainFace {
  border?: UiTint;
  side?: TroopSide;
  initial?: string;
  faded?: boolean;
  bust?: boolean;
  marks?: Partial<Record<Corner, MarkOptions>>;
}

type Without<Options> = { [Option in keyof Options]?: never };

type PortraitOptions =
  | (PlainFace &
      Without<RankedRing> &
      (PortraitPress | PortraitTip | { press?: never; tip?: never; label?: never; chosen?: never }))
  | (Partial<RankedRing> &
      Without<PlainFace> & { tip?: never; chosen?: never } & (
        | { press: () => void; label: string }
        | { press?: never; label?: never }
      ));

const CORNERS = ["topLeft", "bottomLeft", "bottomRight"] as const satisfies readonly Corner[];
const OVERHANG = 4;
const RIM_SHARE = 0.075;
const FADED = 0.5;
const BUST = { size: 90, width: 76, height: 46, foot: 52, left: -22 } as const;

export const portraitOf =
  (look: UiLook) =>
  (url: string | null, own: boolean, size = 28, options: PortraitOptions = {}): UiBox => {
    const { tone, type } = look;
    const { border, side, initial, faded = false, bust = false, marks, rank, ...asked } = options;
    const tint = border ?? (own ? "accent" : undefined);
    const ring = look.disc.portrait[options.chosen ? "chosen" : "rest"];
    const rim = side || options.chosen || tint ? Math.max(2, Math.round(size * RIM_SHARE)) : ring.borderWidth!;
    const inside = size - rim * 2;
    const corners = CORNERS.flatMap((corner) => {
      const mark = marks?.[corner];
      return mark ? [{ corner, mark }] : [];
    });
    const face: UiNode = url
      ? image(url, inside, { ...(!side && { radius: inside / 2 }), ...(faded && { grey: true, opacity: FADED }) })
      : row([initial !== undefined && text(initial, type.strong, tone.muted, { lines: 1 })], {
          width: inside,
          height: inside,
          align: "center",
          justify: "center",
        });
    const pressed = options.press || options.tip ? pressedBy(options) : undefined;
    if (url && bust) return bustRising(url, pressed);
    if (rank) return rankedFace(look, url, size, { ...asked, rank }, pressed);
    return stack(
      [
        column([], {
          width: size,
          height: size,
          paint: side
            ? hexagonOf(look, side)
            : {
                ...ring,
                ...(!options.chosen && tint !== undefined && { border: tintOf(look, tint) }),
                borderWidth: rim,
              },
        }),
        column([face], { offset: [rim, rim], silent: true }),
        ...corners.map(({ corner, mark }) =>
          column([markOf(look)(mark)], { key: corner, offset: placeOf(corner, size - mark.size) }),
        ),
      ],
      pressed
        ? { width: size, height: size, element: pressed }
        : { width: size, height: size, silent: corners.length === 0 },
    );
  };

const bustRising = (url: string, element: UiElement | undefined): UiBox =>
  stack([image(url, BUST.size, { offset: [BUST.left, BUST.foot - BUST.size] })], {
    width: BUST.width,
    height: BUST.height,
    element,
  });

const pressedBy = ({ press, tip, label, chosen }: PortraitPress | PortraitTip): UiElement => ({
  tag: "button",
  label,
  tip,
  press,
  ...(chosen !== undefined && { attributes: { role: "radio", "aria-checked": String(chosen) } }),
});

const placeOf = (corner: Corner, room: number): readonly [number, number] => [
  corner === "bottomRight" ? room + OVERHANG : -OVERHANG,
  corner === "topLeft" ? -OVERHANG : room + OVERHANG,
];
