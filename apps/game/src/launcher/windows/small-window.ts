import type { UiPageSize } from "@/three/ui/parts/page";
import { button, read, frame } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const WINDOW_WIDTH = 460;
export const PAGE_MARGIN = 20;
export const PAGE_HEIGHT_MARGIN = 32;
const WINDOW_SIDES = 48;
const WINDOW_HEAD_AND_FOOT = 144;

export interface SmallWindow {
  dialog: (size: UiPageSize) => UiBox;
  close: () => void;
}

interface SmallWindowOptions {
  title: string;
  close: () => void;
  body: (width: number, height: number) => UiChildren;
  gap?: number;
  actions?: UiChildren;
}

const widthIn = ({ width, phone }: UiPageSize): number =>
  phone ? width - PAGE_MARGIN : Math.min(WINDOW_WIDTH, width - PAGE_MARGIN);

export const smallWindow = ({ title, close, body, gap = 12, actions }: SmallWindowOptions): SmallWindow => ({
  close,
  dialog: (size) => {
    const width = widthIn(size);
    const maxHeight = size.height - PAGE_HEIGHT_MARGIN;
    return frame({
      title,
      closing: { label: words.close, iconUrl: iconUrl("close"), close },
      body: [column(body(width - WINDOW_SIDES, maxHeight - WINDOW_HEAD_AND_FOOT), { gap })],
      actions,
      width,
      maxHeight,
    });
  },
});

interface Question {
  title: string;
  line: string;
  verb: string;
  keepWord?: string;
  kind: "primary" | "secondary" | "danger";
  keep: () => void;
  act: () => void;
}

export const questionWindow = ({
  title,
  line,
  verb,
  keepWord = words.keep,
  kind,
  keep,
  act,
}: Question): SmallWindow => ({
  close: keep,
  dialog: (size) =>
    frame({
      title,
      body: [read(line)],
      actions: [button(keepWord, keep, { kind: "quiet" }), button(verb, act, { kind })],
      width: widthIn(size),
      maxHeight: size.height - PAGE_HEIGHT_MARGIN,
    }),
});
