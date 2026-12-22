import type { UiLook } from "./ui-look";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiClosing,
  type UiColor,
  type UiElement,
  type UiNode,
  withAlpha,
} from "./ui-node";

interface UiPage {
  width: number;
  height: number;
  phone: boolean;
  footInset?: number;
}

const DIM: UiColor = [0, 0, 0, 0.6];
const PAGE_MARGIN = 16;
const DIALOG_WIDTH = 480;
const SHEET_HEIGHT_SHARE = 0.92;
const PAINTED_HEAD = { phone: 132, desktop: 168 } as const;
const PAINTING_FADE_SHARE = 0.85;
const CLOSE_SIZE = 44;
const CLOSE_MARGIN = 12;

const FRAME = 10;
const CARVED = 36;

const isGiven = (children: UiChildren | undefined): children is UiChildren => Boolean(children?.some(Boolean));

export const overPage = ({ width, height, phone }: UiPage, dialog: UiBox, close?: () => void): UiBox =>
  stack([dialog], {
    key: `over-${dialog.element?.label}`,
    width,
    height,
    pad: phone ? [0, 0, 0, 0] : [PAGE_MARGIN, PAGE_MARGIN, PAGE_MARGIN, PAGE_MARGIN],
    align: phone ? "end" : "center",
    justify: "center",
    paint: { fill: DIM },
    element: { tag: "div", layer: { modal: true, close } },
  });

export const windowsOf = (look: UiLook) => {
  const { type, tone, radius } = look;

  const paintedWindow = ({
    page,
    title,
    paintingUrl,
    closing,
    body,
  }: {
    page: UiPage;
    title: string;
    paintingUrl: string;
    closing: UiClosing;
    body: UiChildren;
  }): UiBox => {
    const { phone, footInset = 0 } = page;
    const width = phone ? page.width : Math.min(DIALOG_WIDTH, page.width - PAGE_MARGIN * 2);
    const underFoot = phone ? radius.panel : 0;
    const side = phone ? 20 : 24;
    return column(
      [
        paintedHead(title, paintingUrl, closing, width - FRAME * 2, phone),
        column(body, { gap: 20, pad: [8, side, side + footInset + underFoot, side], scroll: {} }),
      ],
      {
        width,
        maxHeight: phone ? Math.round(page.height * SHEET_HEIGHT_SHARE) + underFoot : page.height - PAGE_MARGIN * 2,
        offset: [0, underFoot],
        pad: [FRAME, FRAME, FRAME, FRAME],
        paint: look.surface.sheet.rest,
        element: dialogElement(title),
      },
    );
  };

  const paintedHead = (
    title: string,
    paintingUrl: string,
    closing: UiClosing,
    width: number,
    phone: boolean,
  ): UiBox => {
    const height = PAINTED_HEAD[phone ? "phone" : "desktop"];
    return stack(
      [
        { ...image(paintingUrl, width, { radius: radius.panel }), height },
        column([], {
          width,
          height: Math.round(height * PAINTING_FADE_SHARE),
          paint: { fill: withAlpha(tone.surface, 0), fillTo: tone.surface },
        }),
        row([text(title, type.title, tone.gold, { element: { tag: "h2" }, lines: 2, shrink: true })], {
          width,
          pad: phone ? [16, 20, 16, 20] : [20, 24, 20, 24],
        }),
        {
          ...closeMark(closing, CLOSE_SIZE),
          offset: [width - CLOSE_SIZE - CLOSE_MARGIN, CLOSE_SIZE + CLOSE_MARGIN - height],
        },
      ],
      { width, height, align: "end", element: { tag: "div", dragDown: closing.close } },
    );
  };

  const frame = ({
    title,
    label = title,
    iconUrl,
    cue,
    closing,
    body,
    note,
    actions,
    width,
    maxHeight,
    footInset = 0,
    layer,
    attributes,
  }: {
    title: string;
    label?: string;
    iconUrl?: string;
    cue?: UiChildren;
    closing?: UiClosing;
    body: UiChildren;
    note?: UiNode;
    actions?: UiChildren;
    width?: number;
    maxHeight: number;
    footInset?: number;
    layer?: UiElement["layer"];
    attributes?: UiElement["attributes"];
  }): UiBox => {
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, right, bottom, left] = look.panel.bodyPad;
    return column(
      [
        row(
          [
            iconUrl && image(iconUrl, look.panel.iconSize),
            row([text(title, type.heading, tone.gold, { element: { tag: "h2" }, lines: 1, shrink: true })], {
              grow: 1,
            }),
            ...(cue ?? []),
            closing && closeMark(closing, look.control),
          ],
          {
            gap: 10,
            pad: [look.panel.titlePad[0] + 4, CARVED, look.panel.titlePad[2], CARVED],
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        line(),
        column(body, { pad: [top, right, hasFoot ? bottom : bottom + footInset, left], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row([note && row([note], { grow: 1, align: "center" }), isGiven(actions) && actionRow(actions, !note)], {
            gap: 8,
            align: "center",
            pad: [12, CARVED, 24 + footInset, CARVED],
          }),
      ],
      {
        width,
        maxHeight,
        paint: look.surface.sheet.rest,
        element: { ...dialogElement(label, { ...OPEN_SHEET_MARK, ...attributes }), layer },
      },
    );
  };

  const actionRow = (actions: UiChildren, wholeFoot: boolean): UiBox =>
    row(actions, { gap: 8, align: "center", justify: "end", wrap: wholeFoot, grow: wholeFoot ? 1 : undefined });

  const closeMark = ({ label, iconUrl, close }: UiClosing, size: number): UiBox =>
    row([image(iconUrl, 22)], {
      width: size,
      height: size,
      align: "center",
      justify: "center",
      paint: look.disc.button.rest,
      hover: look.disc.button.hover,
      element: { tag: "button", label, press: close },
    });

  const line = (): UiBox => column([], { height: 1, paint: { fill: tone.divider } });

  return { paintedWindow, frame };
};

const OPEN_SHEET_MARK = { "data-kit-sheet": "" };

const dialogElement = (label: string, attributes?: UiElement["attributes"]): UiElement => ({
  tag: "section",
  label,
  attributes: { role: "dialog", tabindex: "-1", ...attributes },
});
