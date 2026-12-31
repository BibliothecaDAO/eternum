import type { WindowStand } from "../use-place-view";
import type { UiPageSize } from "@/three/ui/parts/page";
import type { UiLook } from "@/three/ui/ui-look";
import { windowKit } from "@/three/game-ui/window-kit";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiNode, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

const WINDOW_WIDTH = 480;
const PAGE_MARGIN = 16;
const PAGE_HEIGHT_MARGIN = 32;
const WINDOW_FOOT = 64;

export interface SmallWindow extends WindowStand {
  dialog: (size: UiPageSize & { seated?: boolean; context?: UiNode }) => UiBox;
  close?: () => void;
}

interface WindowOptions {
  title: string;
  iconUrl?: string;
  back?: UiNode;
  fullHeight?: boolean;
  close?: () => void;
  over?: (phone: boolean) => UiChildren | false;
  body: (width: number, height: number, phone: boolean) => UiChildren;
  gap?: number;
  actions?: UiChildren;
  attributes?: Readonly<Record<string, string>>;
  computerWidth?: number;
  reading?: boolean;
}

const widthIn = ({ width, phone }: UiPageSize, computerWidth = WINDOW_WIDTH): number =>
  phone ? width - PAGE_MARGIN : Math.min(computerWidth, width - PAGE_MARGIN);

export const smallWindow = (
  { close, body, over, computerWidth, gap = 12, ...options }: WindowOptions,
  look: UiLook = windowKit().look,
): SmallWindow => ({
  close,
  dialog: (size) => {
    const { phone, seated } = size;
    const width = seated ? size.width : widthIn(size, computerWidth);
    const maxHeight = seated || !phone ? size.height : size.height - PAGE_HEIGHT_MARGIN;
    const inside = width - 2 * look.skin.window.inside;
    return kitOf(look).frame({
      ...options,
      phone,
      context: size.context,
      closing: close && { label: words.close, close },
      over: over?.(phone) || undefined,
      body: [column(body(inside, maxHeight - WINDOW_FOOT - (phone && close ? 48 : 0), phone), { gap })],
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
    windowKit().confirm({
      title,
      lines: [line],
      verb,
      keepWord,
      kind,
      keep,
      act,
      window: { phone: size.phone, width: widthIn(size), maxHeight: size.height - PAGE_HEIGHT_MARGIN },
    }),
});
