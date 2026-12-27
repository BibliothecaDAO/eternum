import { LOADING_BAR_HEIGHT } from "../ui-loading-bar";
import type { UiLook } from "../ui-look";
import { colorOf, column, row, stack, text, type UiBox, type UiElement } from "../ui-node";
import { tileOf } from "../ui-tile";
import { tileInsets, VIOLET, VIOLET_LINE } from "../ui-tile-pen";

const FACE_RADIUS = 4;
const LETTERS = { size: 20, line: 26 } as const;

export const framedBarOf =
  (look: UiLook) =>
  (share: number, width: number, element: UiElement | undefined): UiBox => {
    const percent = Math.round(share * 100);
    const height = LOADING_BAR_HEIGHT;
    const { face, line } = tileInsets({ width, height });
    const inside = (inset: number) => ({ width: width - inset * 2, height: height - inset * 2 });
    const filled = (inside(face).width * percent) / 100;
    const violet = { fill: colorOf(VIOLET[0]![1]), fillTo: colorOf(VIOLET.at(-1)![1]) };
    return stack(
      [
        column([], { width, height, paint: { rendered: tileOf({ face: "well" }, "rest") } }),
        row(
          [
            filled > 0 &&
              row(
                [
                  column([], { width: filled, height: inside(face).height, paint: { ...violet, radius: FACE_RADIUS } }),
                  filled > FACE_RADIUS &&
                    column([], {
                      width: FACE_RADIUS,
                      height: inside(face).height,
                      offset: [-FACE_RADIUS, 0],
                      paint: violet,
                    }),
                ],
                { width: filled, height: inside(face).height },
              ),
          ],
          { width, height, align: "center", pad: [0, face, 0, face] },
        ),
        column([], { ...inside(line), paint: { border: colorOf(VIOLET_LINE), borderWidth: 1, radius: FACE_RADIUS } }),
        text(`${percent}%`, { ...look.type.strong, ...LETTERS }, look.tone.ink, { lines: 1 }),
      ],
      {
        width,
        height,
        align: "center",
        justify: "center",
        element,
      },
    );
  };
