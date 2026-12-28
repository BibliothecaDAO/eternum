import { LOADING_BAR } from "../ui-loading-bar";
import type { UiLook } from "../ui-look";
import { colorOf, column, row, stack, text, type UiBox, type UiElement } from "../ui-node";
import { tileOf } from "../ui-tile";

export const framedBarOf =
  (look: UiLook) =>
  (share: number, width: number, element: UiElement | undefined): UiBox => {
    const percent = Math.round(share * 100);
    const { height, track, foot, inset, letters, well, start, end } = LOADING_BAR;
    const span = width - 2 * inset;
    const label = { ...look.type.strong, size: letters, line: letters + 5 };
    return stack(
      [
        column([], { width, height, paint: { rendered: tileOf({ face: "well" }, "rest") } }),
        row([text(`${percent}%`, label, look.tone.gold, { lines: 1 })], {
          width,
          height: height - foot - track,
          align: "center",
          justify: "center",
        }),
        row(
          [
            percent > 0 &&
              column([], {
                width: (span * percent) / 100,
                height: track,
                paint: { fill: colorOf(start), fillTo: colorOf(end) },
              }),
          ],
          { width: span, height: track, offset: [inset, height - foot - track], paint: { fill: colorOf(well) } },
        ),
      ],
      { width, height, element },
    );
  };
