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
import type { windowsOf } from "../ui-window";
import { plateOf } from "./plate";

type DrawButton = (
  label: string,
  press: () => void,
  options: { kind: "primary"; busy?: string; grow: number },
) => UiBox;

type DrawFrame = ReturnType<typeof windowsOf>["frame"];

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
  closing?: UiClosing;
  attributes?: UiElement["attributes"];
}

const WIDTH = 420;
const PAGE_EDGE = 10;
const PAGE_HEIGHT_EDGE = 32;
const PICTURE_HEIGHT = 132;
const PICTURE_CUT = 10;
const SIGN = { disc: 76, picture: 48 };

export const messageCardOf = (look: UiLook, button: DrawButton, frame: DrawFrame) => {
  const { type, tone } = look;
  const plate = plateOf(look);

  const pictureOf = ({ pictureUrl, focus, signUrl }: MessageCardOptions, width: number): UiBox => {
    const sign = row([image(signUrl, SIGN.picture)], {
      width: SIGN.disc,
      height: SIGN.disc,
      align: "center",
      justify: "center",
      offset: [(width - SIGN.disc) / 2, PICTURE_HEIGHT - SIGN.disc / 2],
    });
    return stack(
      [
        image(pictureUrl, width, { height: PICTURE_HEIGHT, focus, fill: true, cut: PICTURE_CUT }),
        plate(sign, { face: "round" }),
      ],
      { width, height: PICTURE_HEIGHT + SIGN.disc / 2 },
    );
  };

  const saidIn = ({ lines, rows = [] }: MessageCardOptions): UiBox =>
    column(
      [
        ...lines.map((line) =>
          text(line.text, line.strong ? type.strong : type.body, tone.ink, {
            align: "center",
            element: { tag: "p", attributes: { "data-message-line": "" } },
          }),
        ),
        ...rows,
      ],
      { gap: 8 },
    );

  return (options: MessageCardOptions, page: UiPageSize & { seated?: boolean }): UiBox => {
    const { title, action, closing, attributes } = options;
    const width = page.seated ? page.width : Math.min(WIDTH, page.width - 2 * PAGE_EDGE);
    const { label, press, busy } = action;
    return frame({
      title,
      closing,
      width,
      maxHeight: page.seated ? page.height : page.height - PAGE_HEIGHT_EDGE,
      attributes: { "aria-modal": "true", ...attributes },
      body: [column([pictureOf(options, width - 2 * look.skin.window.inside), saidIn(options)], { gap: 10 })],
      actions: [button(label, press, { kind: "primary", busy, grow: 1 })],
    });
  };
};
