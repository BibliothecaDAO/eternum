import { closeButton } from "./close-button";
import { insideFrame } from "../ui-faces";
import type { UiLook } from "../ui-look";
import { column, row, text, type UiBox, type UiChildren, type UiElement } from "../ui-node";

interface ChatFrameOptions {
  label: string;
  head: UiChildren;
  closing?: { label: string; close: () => void };
  body: (inside: { width: number; height: number }) => UiChildren;
  width: number;
  height: number;
  attributes?: UiElement["attributes"];
}

const HEAD = { height: 44, gap: 8 } as const;
const GAP = 10;

export const chatFrameOf = (look: UiLook) => {
  const chatFrame = ({ label, head, closing, body, width, height, attributes }: ChatFrameOptions): UiBox => {
    const pad = insideFrame(look.frame.pane, [12, 12, 12, 12]);
    const [top, right, foot, left] = pad;
    return column(
      [
        row(
          [
            text(label, look.type.title, look.tone.ink, { lines: 1, shrink: true, grow: 1 }),
            closing && closeButton(look, closing.label, closing.close),
          ],
          {
            height: HEAD.height,
            gap: HEAD.gap,
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        row(head, { height: HEAD.height, gap: HEAD.gap, align: "center" }),
        ...body({ width: width - left - right, height: height - top - foot - 2 * (HEAD.height + GAP) }),
      ],
      {
        width,
        height,
        gap: GAP,
        pad,
        comesWhole: label,
        paint: look.surface.pane.rest,
        element: {
          tag: "section",
          label,
          attributes: { role: "dialog", tabindex: "-1", "data-kit-sheet": "", ...attributes },
        },
      },
    );
  };

  return { chatFrame };
};
