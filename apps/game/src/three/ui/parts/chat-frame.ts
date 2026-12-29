import { insideFrame } from "../ui-faces";
import type { UiLook } from "../ui-look";
import { column, row, type UiBox, type UiChildren, type UiElement } from "../ui-node";
import { windowsOf } from "../ui-window";
import { placePicture } from "./court";
import { closeButton } from "./close-button";

interface ChatFrameOptions {
  phone: boolean;
  label: string;
  eyebrow: string;
  head: UiChildren;
  closing?: { label: string; close: () => void };
  body: (inside: { width: number; height: number }) => UiChildren;
  width: number;
  height: number;
  attributes?: UiElement["attributes"];
}

const TABS = 44;
const GAP = 8;
const READING_ROOM = 220;
const BANNER = 84;

export const chatFrameOf = (look: UiLook) => {
  const { banner } = windowsOf(look);
  const chatFrame = ({
    phone,
    label,
    eyebrow,
    head,
    closing,
    body,
    width,
    height,
    attributes,
  }: ChatFrameOptions): UiBox => {
    const hasTabs = head.some(Boolean);
    const compact = hasTabs && height < READING_ROOM + BANNER;
    const title = compact ? 0 : BANNER;
    const pad = insideFrame(look.frame.pane, [GAP, 12, 12, 12]);
    const [top, right, foot, left] = pad;
    const inside = { width: width - left - right, height: height - title - top - foot - (hasTabs ? TABS + GAP : 0) };
    const tabs =
      hasTabs &&
      row([...head, compact && phone && closing && closeButton(look, closing.label, closing.close)], {
        height: TABS,
        gap: GAP,
        align: "center",
        element: compact ? { tag: "div", dragDown: closing?.close } : undefined,
      });
    return column(
      [
        !compact &&
          banner({
            phone,
            artUrl: placePicture("chat"),
            painting: "frontier-mist",
            title: label,
            eyebrow,
            closing,
            width,
            height: title,
          }),
        column([tabs, ...body(inside)], { gap: GAP, pad }),
      ],
      {
        width,
        height,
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
