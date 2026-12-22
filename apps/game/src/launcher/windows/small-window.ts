import type { UiPageSize } from "@/three/ui/parts/page";
import { button, read } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { frame } from "./window-kit";

const WINDOW_WIDTH = 460;
const PAGE_MARGIN = 20;
const WINDOW_SIDES = 48;

export interface SmallWindow {
  dialog: (size: UiPageSize) => UiBox;
  close: () => void;
}

interface SmallWindowOptions {
  title: string;
  close: () => void;
  body: (width: number) => UiChildren;
  gap?: number;
}

const widthIn = ({ width, phone }: UiPageSize): number =>
  phone ? width - PAGE_MARGIN : Math.min(WINDOW_WIDTH, width - PAGE_MARGIN);

export const smallWindow = ({ title, close, body, gap = 12 }: SmallWindowOptions): SmallWindow => ({
  close,
  dialog: (size) => {
    const width = widthIn(size);
    return frame({
      title,
      closing: { label: words.close, iconUrl: iconUrl("close"), close },
      body: [column(body(width - WINDOW_SIDES), { gap })],
      width,
      maxHeight: size.height - PAGE_MARGIN,
    });
  },
});

interface Question {
  title: string;
  line: string;
  verb: string;
  kind: "secondary" | "danger";
  keep: () => void;
  act: () => void;
}

export const questionWindow = ({ title, line, verb, kind, keep, act }: Question): SmallWindow => ({
  close: keep,
  dialog: (size) =>
    frame({
      title,
      body: [read(line)],
      actions: [button(words.keep, keep, { kind: "quiet" }), button(verb, act, { kind })],
      width: widthIn(size),
      maxHeight: size.height - PAGE_MARGIN,
    }),
});
