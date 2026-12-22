import { heightWithin } from "../ui-layout";
import type { UiLook } from "../ui-look";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiClosing,
  type UiNode,
  type UiTextStyle,
  withAlpha,
} from "../ui-node";

export interface UiPageSize {
  width: number;
  height: number;
  phone: boolean;
  footInset?: number;
}

export type UiPageBody = (size: UiPageSize) => UiChildren;

interface UiPageLink {
  word: string;
  href: string;
  iconUrl?: string;
}

interface UiPageFooter {
  columns: readonly { title: string; links: readonly UiPageLink[] }[];
  line: string;
  follow: (href: string) => void;
}

interface UiPageOptions {
  title?: string;
  aside?: UiNode | null;
  body: UiPageBody;
  foot?: UiNode;
  footer?: UiPageFooter;
}

interface UiDoorPageOptions {
  mark: { url: string; width: number; height: number };
  title: string;
  line?: string;
  body: UiPageBody;
  closing?: UiClosing;
}

const WIDEST_PAGE = 1680;
const SIDE = { phone: 16, desktop: 40 } as const;
const LINK_HEIGHT = 32;
const LINK_ICON = 18;

const DOOR = {
  title: { least: 26, most: 36 },
  panelWidth: 528,
  cardWidth: 384,
  artPad: 64,
  leastAbove: 40,
  phoneCardTop: 164,
  phoneSide: 14,
  phoneMark: 88,
  closeSize: 40,
} as const;

export const DOOR_PANEL_WIDTH = DOOR.panelWidth;

const between = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value));

export const pagesOf = (look: UiLook) => {
  const { type, tone, radius } = look;
  const lineAcross = (): UiBox => column([], { height: 1, paint: { fill: tone.divider } });

  const page = (options: UiPageOptions, size: UiPageSize): UiBox => {
    if (!options.foot) return pageColumn(options, size);
    const band = footBand(options.foot, size.footInset);
    const height = size.height - heightWithin(band, size.width);
    return column([pageColumn(options, { ...size, height, footInset: 0 }), band]);
  };

  const footBand = (foot: UiNode, footInset = 0): UiBox =>
    column([lineAcross(), row([foot], { pad: [10, 16, 12 + footInset, 16], justify: "center" })], {
      key: "foot",
      paint: { fill: tone.ground },
    });

  const pageColumn = ({ title, aside, body, footer }: UiPageOptions, size: UiPageSize): UiBox => {
    const { width, height, phone, footInset = 0 } = size;
    const side = phone ? SIDE.phone : Math.max(SIDE.desktop, (width - WIDEST_PAGE) / 2 + SIDE.desktop);
    const inner = { ...size, width: width - side * 2 };
    return column(
      [
        title !== undefined &&
          row([text(title, type.title, tone.ink, { element: { tag: "h1" }, grow: 1 }), aside], {
            gap: 16,
            align: "center",
          }),
        ...body(inner),
        footer && pageFooter(footer, phone),
      ],
      {
        key: "page",
        width,
        height,
        gap: phone ? 16 : 24,
        pad: [phone ? 0 : 40, side, (phone ? 16 : 40) + footInset, side],
        scroll: {},
        element: { tag: "div", attributes: { "data-page": "" } },
      },
    );
  };

  const pageFooter = ({ columns, line, follow }: UiPageFooter, phone: boolean): UiBox => {
    const shown = columns.map(({ title, links }) =>
      column(
        [
          row([text(title, { ...type.label, family: type.control.family }, tone.gold)], { pad: [0, 0, 4, 0] }),
          ...links.map((link) => footerLink(link, follow)),
        ],
        { key: title, grow: 1, gap: 8, align: "start", element: { tag: "section", label: title } },
      ),
    );
    return column(
      [
        lineAcross(),
        phone ? column(shown, { gap: 24 }) : row(shown, { gap: 32, align: "start" }),
        column([lineAcross(), text(line, type.labelLight, tone.muted)], { gap: 20, pad: [phone ? 8 : 0, 0, 20, 0] }),
      ],
      { key: "footer", gap: phone ? 32 : 40, pad: [phone ? 40 : 64, 0, 0, 0] },
    );
  };

  const footerLink = ({ word, href, iconUrl }: UiPageLink, follow: (href: string) => void): UiBox =>
    row(
      [iconUrl && image(iconUrl, LINK_ICON), text(word, { ...type.labelLight, family: type.control.family }, tone.ink)],
      {
        key: href,
        gap: 8,
        height: LINK_HEIGHT,
        align: "center",
        paint: { fill: withAlpha(tone.bright, 0), radius: radius.chip },
        hover: { fill: withAlpha(tone.bright, 0.12) },
        element: { tag: "a", href, press: () => follow(href) },
      },
    );

  const doorPage = (options: UiDoorPageOptions, size: UiPageSize): UiBox =>
    stack(
      [
        size.phone ? doorOnPhone(options, size) : doorOnDesktop(options, size),
        options.closing && doorCross(options.closing, size.width),
      ],
      { key: "door", width: size.width, height: size.height },
    );

  const doorMark = ({ url, width, height }: UiDoorPageOptions["mark"], tall: number): UiNode =>
    image(url, Math.round((tall * width) / height), { height: tall });

  const doorOnPhone = ({ mark, title, line, body }: UiDoorPageOptions, size: UiPageSize): UiBox => {
    const { width, height, footInset = 0 } = size;
    const cardWidth = width - DOOR.phoneSide * 2;
    const card = column(
      [doorHead(title, line, width, "center"), column(body({ ...size, width: cardWidth - 34 }), { key: "step" })],
      {
        gap: 12,
        pad: [16, 17, 14, 17],
        paint: {
          fill: withAlpha(tone.raised, 0.95),
          fillTo: withAlpha(tone.surface, 0.97),
          border: tone.lineStrong,
          borderWidth: 1,
          radius: radius.panel,
          shadow: 36,
        },
      },
    );
    return stack(
      [
        row([doorMark(mark, DOOR.phoneMark)], { width, height, pad: [14, 0, 0, 0], align: "start", justify: "center" }),
        column([card], {
          key: "panel",
          width,
          height: height - DOOR.phoneCardTop,
          offset: [0, DOOR.phoneCardTop],
          pad: [0, DOOR.phoneSide, 16 + footInset, DOOR.phoneSide],
          scroll: {},
        }),
      ],
      { width, height },
    );
  };

  const doorOnDesktop = ({ mark, title, line, body }: UiDoorPageOptions, size: UiPageSize): UiBox => {
    const { width, height } = size;
    const card = column(
      [doorHead(title, line, width, "start"), column(body({ ...size, width: DOOR.cardWidth }), { key: "step" })],
      { width: DOOR.cardWidth, gap: 16 },
    );
    const above = Math.max(DOOR.leastAbove, (height - heightWithin(card, DOOR.cardWidth)) / 2);
    return row(
      [
        row([doorMark(mark, between(128, height * 0.2, 184))], {
          grow: 1,
          height,
          pad: [0, 0, 0, DOOR.artPad],
          align: "center",
        }),
        column([], { width: 1, height, paint: { fill: tone.line } }),
        column([card], {
          key: "panel",
          width: DOOR.panelWidth - 1,
          height,
          pad: [above, 0, DOOR.leastAbove, 0],
          align: "center",
          paint: { fill: tone.ground },
          scroll: {},
        }),
      ],
      { width, height },
    );
  };

  const doorHead = (title: string, line: string | undefined, width: number, align: "start" | "center"): UiBox => {
    const size = between(DOOR.title.least, width * 0.032, DOOR.title.most);
    const letters: UiTextStyle = { ...type.heading, size, line: Math.round(size * 1.15) };
    return column(
      [
        text(title, letters, tone.bright, { align, element: { tag: "h2" } }),
        line !== undefined && text(line, type.labelLight, tone.muted, { align, element: { tag: "p" } }),
      ],
      { gap: 4 },
    );
  };

  const doorCross = ({ label, iconUrl, close }: UiClosing, width: number): UiBox =>
    row([image(iconUrl, 20)], {
      key: "close",
      width: DOOR.closeSize,
      height: DOOR.closeSize,
      offset: [width - DOOR.closeSize - 16, 16],
      align: "center",
      justify: "center",
      paint: { fill: withAlpha(tone.ground, 0.78), border: tone.lineStrong, borderWidth: 1, radius: radius.control },
      hover: { border: tone.gold },
      element: { tag: "button", label, press: close },
    });

  return { page, doorPage };
};
