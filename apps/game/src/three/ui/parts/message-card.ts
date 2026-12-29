import type { UiLook } from "../ui-look";
import { column, text, type UiBox, type UiClosing, type UiElement, type UiImage, type UiNode } from "../ui-node";
import type { UiPageSize } from "./page";
import type { windowsOf } from "../ui-window";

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
  eyebrow: string;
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
export const messageCardOf = (look: UiLook, button: DrawButton, frame: DrawFrame) => {
  const { type, tone } = look;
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
      phone: page.phone,
      banner: {
        eyebrow: options.eyebrow,
        pictureUrl: options.pictureUrl,
        artUrl: options.signUrl,
        focus: options.focus,
      },
      closing,
      width,
      maxHeight: page.seated ? page.height : page.height - PAGE_HEIGHT_EDGE,
      attributes: { "aria-modal": "true", ...attributes },
      body: [saidIn(options)],
      actions: [button(label, press, { kind: "primary", busy, grow: 1 })],
    });
  };
};
