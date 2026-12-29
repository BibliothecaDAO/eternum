import type { WindowStand } from "../use-place-view";
import type { Painting } from "@/three/constants/paintings";
import type { UiPageSize } from "@/three/ui/parts/page";
import { appLook, confirm, frame } from "@/three/ui/ui-kit";
import { column, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const WINDOW_WIDTH = 480;
const PAGE_MARGIN = 16;
const PAGE_HEIGHT_MARGIN = 32;
const WINDOW_HEAD_AND_FOOT = 144;

export interface SmallWindow extends WindowStand {
  dialog: (size: UiPageSize & { seated?: boolean; banner?: (title: string) => WindowOptions["banner"] }) => UiBox;
  close?: () => void;
}

interface WindowOptions {
  banner: Parameters<typeof frame>[0]["banner"];
  title: string;
  close?: () => void;
  over?: (phone: boolean) => UiChildren | false;
  body: (width: number, height: number, phone: boolean) => UiChildren;
  gap?: number;
  actions?: UiChildren;
  attributes?: Readonly<Record<string, string>>;
  computerWidth?: number;
  reading?: boolean;
}

export const windowBanner = (painting: Painting, icon: IconMeaning, eyebrow: string = words.footer.realms) => ({
  painting,
  artUrl: iconUrl(icon, 256),
  eyebrow,
});

const widthIn = ({ width, phone }: UiPageSize, computerWidth = WINDOW_WIDTH): number =>
  phone ? width - PAGE_MARGIN : Math.min(computerWidth, width - PAGE_MARGIN);

export const smallWindow = ({
  close,
  body,
  over,
  banner,
  computerWidth,
  gap = 12,
  ...options
}: WindowOptions): SmallWindow => ({
  close,
  dialog: (size) => {
    const { phone, seated } = size;
    const width = seated ? size.width : widthIn(size, computerWidth);
    const maxHeight = seated ? size.height : size.height - PAGE_HEIGHT_MARGIN;
    const inside = width - 2 * appLook().skin.window.inside;
    return frame({
      ...options,
      phone,
      banner: size.banner?.(options.title) ?? banner,
      closing: close && { label: words.close, iconUrl: iconUrl("close"), close },
      over: over?.(phone) || undefined,
      body: [column(body(inside, maxHeight - WINDOW_HEAD_AND_FOOT, phone), { gap })],
      width,
      maxHeight,
    });
  },
});

interface Question {
  banner: WindowOptions["banner"];
  title: string;
  line: string;
  verb: string;
  keepWord?: string;
  kind: "primary" | "secondary" | "danger";
  keep: () => void;
  act: () => void;
}

export const questionWindow = ({
  banner,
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
      window: { phone: size.phone, banner, width: widthIn(size), maxHeight: size.height - PAGE_HEIGHT_MARGIN },
    }),
});
