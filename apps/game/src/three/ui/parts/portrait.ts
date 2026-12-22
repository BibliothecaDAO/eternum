import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiNode } from "../ui-node";
import { markOf, type MarkOptions } from "./mark";

type Corner = "topLeft" | "bottomLeft" | "bottomRight";

export interface PortraitOptions {
  border?: UiTint;
  initial?: string;
  marks?: Partial<Record<Corner, MarkOptions>>;
}

const CORNERS = ["topLeft", "bottomLeft", "bottomRight"] as const satisfies readonly Corner[];
const OVERHANG = 4;

export const portraitOf =
  (look: UiLook) =>
  (url: string | null, own: boolean, size = 28, { border, initial, marks }: PortraitOptions = {}): UiBox => {
    const { tone, type } = look;
    const inside = size - 2;
    const corners = CORNERS.flatMap((corner) => {
      const mark = marks?.[corner];
      return mark ? [{ corner, mark }] : [];
    });
    const face: UiNode = url
      ? image(url, inside, { radius: size / 2 })
      : row([initial !== undefined && text(initial, type.strong, tone.muted, { lines: 1 })], {
          width: inside,
          height: inside,
          align: "center",
          justify: "center",
          paint: { fill: tone.raised, radius: size / 2 },
        });
    return stack(
      [
        column([face], { offset: [1, 1], silent: true }),
        column([], {
          width: size,
          height: size,
          paint: {
            border: tintOf(look, border ?? (own ? "accent" : "lineStrong")),
            borderWidth: 1.5,
            radius: size / 2,
          },
        }),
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
