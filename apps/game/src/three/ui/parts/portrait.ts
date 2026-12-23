import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiNode } from "../ui-node";
import { markOf, type MarkOptions } from "./mark";

type Corner = "topLeft" | "bottomLeft" | "bottomRight";

interface PortraitOptions {
  border?: UiTint;
  initial?: string;
  faded?: boolean;
  marks?: Partial<Record<Corner, MarkOptions>>;
}

const CORNERS = ["topLeft", "bottomLeft", "bottomRight"] as const satisfies readonly Corner[];
const OVERHANG = 4;
const RIM_SHARE = 0.075;
const FADED = 0.5;

export const portraitOf =
  (look: UiLook) =>
  (
    url: string | null,
    own: boolean,
    size = 28,
    { border, initial, faded = false, marks }: PortraitOptions = {},
  ): UiBox => {
    const { tone, type } = look;
    const rim = Math.max(2, Math.round(size * RIM_SHARE));
    const inside = size - rim * 2;
    const edge = border ?? (own ? "accent" : undefined);
    const corners = CORNERS.flatMap((corner) => {
      const mark = marks?.[corner];
      return mark ? [{ corner, mark }] : [];
    });
    const face: UiNode = url
      ? image(url, inside, { radius: inside / 2, ...(faded && { grey: true, opacity: FADED }) })
      : row([initial !== undefined && text(initial, type.strong, tone.muted, { lines: 1 })], {
          width: inside,
          height: inside,
          align: "center",
          justify: "center",
        });
    return stack(
      [
        column([], {
          width: size,
          height: size,
          paint: {
            ...look.disc.portrait.rest,
            ...(edge !== undefined && { border: tintOf(look, edge), borderWidth: rim }),
          },
        }),
        column([face], { offset: [rim, rim], silent: true }),
        ...corners.map(({ corner, mark }) =>
          column([markOf(look)(mark)], { key: corner, offset: placeOf(corner, size - mark.size) }),
        ),
      ],
      { width: size, height: size, silent: corners.length === 0 },
    );
  };

const placeOf = (corner: Corner, room: number): readonly [number, number] => [
  corner === "bottomRight" ? room + OVERHANG : -OVERHANG,
  corner === "topLeft" ? -OVERHANG : room + OVERHANG,
];
