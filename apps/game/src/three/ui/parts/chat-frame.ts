import { insideFrame } from "../ui-faces";
import type { UiLook } from "../ui-look";
import { column, row, type UiBox, type UiChildren, type UiElement } from "../ui-node";
import { closeButton } from "./close-button";

interface ChatFrameOptions {
  phone: boolean;
  label: string;
  head: UiChildren;
  closing?: { label: string; close: () => void };
  body: (inside: { width: number; height: number }) => UiChildren;
  width: number;
  height: number;
  attributes?: UiElement["attributes"];
}

const TABS = 44;
const GAP = 8;

export const chatFrameOf = (look: UiLook) => {
  const chatFrame = ({ phone, label, head, closing, body, width, height, attributes }: ChatFrameOptions): UiBox => {
    const controls = head.some(Boolean) || (phone && closing);
    const pad = insideFrame(look.frame.pane, [GAP, 12, 12, 12]);
    const [top, right, foot, left] = pad;
    const inside = { width: width - left - right, height: height - top - foot - (controls ? TABS + GAP : 0) };
    const tabs =
      controls &&
      row([row(head, { grow: 1, gap: GAP }), phone && closing && closeButton(look, closing.label, closing.close)], {
        height: TABS,
        gap: GAP,
        align: "center",
        element: { tag: "div", dragDown: closing?.close },
      });
    return column([tabs, ...body(inside)], {
      gap: GAP,
      pad,
      width,
      height,
      comesWhole: label,
      paint: look.surface.pane.rest,
      element: {
        tag: "section",
        label,
        attributes: { role: "dialog", tabindex: "-1", "data-kit-sheet": "", ...attributes },
      },
    });
  };

  return { chatFrame };
};
