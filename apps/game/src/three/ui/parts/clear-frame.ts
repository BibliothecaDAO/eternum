import { closeButton } from "./close-button";
import { insideFrame } from "../ui-faces";
import type { UiLook } from "../ui-look";
import { column, row, type UiBox, type UiChildren, type UiElement } from "../ui-node";

interface ClearFrameOptions {
  label: string;
  head: UiChildren;
  closing?: { label: string; close: () => void };
  body: (inside: { width: number; height: number }) => UiChildren;
  width: number;
  height: number;
  solid?: boolean;
  attributes?: UiElement["attributes"];
}

const HEAD = { height: 40, gap: 8 } as const;
const GAP = 10;

export const clearFrameOf = (look: UiLook) => {
  const clearFrame = ({ label, head, closing, body, width, height, solid, attributes }: ClearFrameOptions): UiBox => {
    const surface = look.surface.clear && !solid ? "clear" : "pane";
    const pad = insideFrame(look.frame[surface]!, [12, 12, 12, 12]);
    const [top, right, foot, left] = pad;
    return column(
      [
        row(
          [
            row(head, { gap: HEAD.gap, align: "center", grow: 1 }),
            closing && closeButton(look, closing.label, closing.close),
          ],
          {
            height: HEAD.height,
            gap: HEAD.gap,
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        ...body({ width: width - left - right, height: height - top - foot - HEAD.height - GAP }),
      ],
      {
        width,
        height,
        gap: GAP,
        pad,
        comesWhole: label,
        paint: look.surface[surface]!.rest,
        element: {
          tag: "section",
          label,
          attributes: { role: "dialog", tabindex: "-1", "data-kit-sheet": "", ...attributes },
        },
      },
    );
  };

  return { clearFrame };
};
