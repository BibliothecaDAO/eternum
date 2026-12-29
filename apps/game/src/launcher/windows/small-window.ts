import type { WindowStand } from "../use-place-view";
import type { UiPageSize } from "@/three/ui/parts/page";
import { appLook, confirm, frame } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const WINDOW_WIDTH = 480;
const PAGE_MARGIN = 16;
const PAGE_HEIGHT_MARGIN = 32;
const WINDOW_HEAD_AND_FOOT = 144;

export interface SmallWindow extends WindowStand {
  dialog: (size: UiPageSize & { seated?: "open" | "closing"; banner?: WindowOptions["banner"] }) => UiBox;
  close?: () => void;
}

interface WindowOptions {
  banner?: Parameters<typeof frame>[0]["banner"];
  title: string;
  line?: string;
  cue?: UiChildren;
  close?: () => void;
  over?: UiChildren;
  body: (width: number, height: number) => UiChildren;
  gap?: number;
  actions?: UiChildren;
  attributes?: Readonly<Record<string, string>>;
  computerWidth?: number;
  reading?: boolean;
}

interface SmallWindowOptions extends Omit<WindowOptions, "body" | "over"> {
  over?: (phone: boolean) => UiChildren | false;
  body: (width: number, height: number, phone: boolean) => UiChildren;
}

const widthIn = ({ width, phone }: UiPageSize, computerWidth = WINDOW_WIDTH): number =>
  phone ? width - PAGE_MARGIN : Math.min(computerWidth, width - PAGE_MARGIN);

export const smallWindow = (options: SmallWindowOptions): SmallWindow => ({
  close: options.close,
  dialog: (size) =>
    windowWithin(
      {
        ...options,
        banner: options.banner ?? size.banner,
        close: size.seated === "open" ? undefined : options.close,
        over: options.over?.(size.phone) || undefined,
        body: (width, height) => options.body(width, height, size.phone),
      },
      size.seated
        ? { width: size.width, maxHeight: size.height }
        : { width: widthIn(size, options.computerWidth), maxHeight: size.height - PAGE_HEIGHT_MARGIN },
    ),
});

const windowWithin = (
  { title, banner, line, cue, close, over, body, gap = 12, actions, attributes, reading }: WindowOptions,
  { width, maxHeight }: { width: number; maxHeight: number },
): UiBox =>
  frame({
    title,
    banner,
    line,
    cue,
    closing: close && { label: words.close, iconUrl: iconUrl("close"), close },
    over,
    body: [column(body(width - 2 * appLook().skin.window.inside, maxHeight - WINDOW_HEAD_AND_FOOT), { gap })],
    actions,
    width,
    maxHeight,
    attributes,
    reading,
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
    confirm({
      title,
      lines: [line],
      verb,
      keepWord,
      kind,
      keep,
      act,
      window: { width: widthIn(size), maxHeight: size.height - PAGE_HEIGHT_MARGIN },
    }),
});
