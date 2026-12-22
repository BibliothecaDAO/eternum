import type { UiLook } from "../ui-look";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiClosing,
  type UiElement,
  type UiImage,
  type UiNode,
} from "../ui-node";
import type { UiPageSize } from "./page";
import { plateOf } from "./plate";

type DrawButton = (
  label: string,
  press: () => void,
  options: { kind: "primary"; busy?: string; grow: number },
) => UiBox;

type DrawIconButton = (label: string, iconUrl: string, press: () => void) => UiBox;

interface MessageLine {
  text: string;
  strong?: boolean;
}

export interface MessageCardOptions extends Pick<UiImage, "focus"> {
  title: string;
  pictureUrl: string;
  signUrl: string;
  lines: readonly MessageLine[];
  rows?: readonly UiNode[];
  action: { label: string; press: () => void; busy?: string };
  closing: UiClosing;
  attributes?: UiElement["attributes"];
}

const WIDTH = 420;
const PAGE_EDGE = 10;
const PAGE_HEIGHT_EDGE = 32;
const CARVED = 14;
const PICTURE_HEIGHT = 132;
const SIGN = { disc: 76, picture: 48 };
const SIDE = 24;
const FOOT = 24;

export const messageCardOf = (look: UiLook, button: DrawButton, iconButton: DrawIconButton) => {
  const { type, tone } = look;
  const plate = plateOf(look);

  const headOf = ({ pictureUrl, focus, signUrl, closing }: MessageCardOptions, width: number): UiBox => {
    const sign = row([image(signUrl, SIGN.picture)], {
      width: SIGN.disc,
      height: SIGN.disc,
      align: "center",
      justify: "center",
      offset: [(width - SIGN.disc) / 2, PICTURE_HEIGHT - SIGN.disc / 2],
    });
    return stack(
      [
        image(pictureUrl, width, { height: PICTURE_HEIGHT, focus, fill: true, radius: look.radius.control }),
        plate(sign, { face: "round" }),
        row([iconButton(closing.label, closing.iconUrl, closing.close)], { width, justify: "end", pad: [4, 4, 0, 0] }),
      ],
      {
        width,
        height: PICTURE_HEIGHT + SIGN.disc / 2,
        element: { tag: "div", dragDown: closing.close },
      },
    );
  };

  const saidIn = ({ title, lines, rows = [] }: MessageCardOptions): UiBox =>
    column(
      [
        text(title, type.title, tone.gold, { align: "center", element: { tag: "h2" } }),
        ...lines.map((line) =>
          text(line.text, line.strong ? type.strong : type.body, tone.ink, {
            align: "center",
            element: { tag: "p", attributes: { "data-message-line": "" } },
          }),
        ),
        ...rows,
      ],
      { gap: 8, pad: [8, SIDE - CARVED, 16, SIDE - CARVED] },
    );

  return (options: MessageCardOptions, page: UiPageSize): UiBox => {
    const { title, action, attributes } = options;
    const width = Math.min(WIDTH, page.width - 2 * PAGE_EDGE);
    const { label, press, busy } = action;
    return column(
      [
        column([headOf(options, width - 2 * CARVED), saidIn(options)], { scroll: {} }),
        row([button(label, press, { kind: "primary", busy, grow: 1 })], {
          pad: [0, SIDE - CARVED, FOOT - CARVED, SIDE - CARVED],
        }),
      ],
      {
        width,
        maxHeight: page.height - PAGE_HEIGHT_EDGE,
        pad: [CARVED, CARVED, CARVED, CARVED],
        paint: look.surface.sheet.rest,
        element: {
          tag: "section",
          label: title,
          attributes: { role: "dialog", "aria-modal": "true", tabindex: "-1", ...attributes },
        },
      },
    );
  };
};
