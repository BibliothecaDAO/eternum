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
  type UiInsets,
  type UiNode,
  type UiTextStyle,
} from "./ui-node";

interface UiPage {
  width: number;
  height: number;
  phone: boolean;
}

const DIM: UiColor = [0, 0, 0, 0.6];
const PAGE_MARGIN = 16;
const PHONE_EDGES: UiInsets = [10, 10, 14, 10];

const CARVED = 36;
const HEAD_EDGE = 14;
const TITLE_ICON = 34;
const TITLE_SIZES = [
  { from: 400, size: 28 },
  { from: 350, size: 25 },
  { from: 0, size: 22 },
] as const;

const isGiven = (children: UiChildren | undefined): children is UiChildren => Boolean(children?.some(Boolean));

export const overPage = ({ width, height, phone }: UiPage, dialog: UiBox, close?: () => void): UiBox =>
  stack([dialog], {
    key: `over-${dialog.element?.label}`,
    width,
    height,
    pad: phone ? PHONE_EDGES : [PAGE_MARGIN, PAGE_MARGIN, PAGE_MARGIN, PAGE_MARGIN],
    align: phone ? "end" : "center",
    justify: "center",
    paint: { fill: DIM },
    element: { tag: "div", layer: { modal: true, close } },
  });

export const windowsOf = (look: UiLook) => {
  const { type, tone } = look;

  const frame = ({
    title,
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
            closing && column([], { width: look.control }),
            row(
              [
                iconUrl && image(iconUrl, TITLE_ICON),
                text(title, titleWithin(width), tone.gold, { element: { tag: "h2" }, lines: 1, shrink: true }),
                ...(cue ?? []),
              ],
              { grow: 1, gap: 8, align: "center", justify: "center" },
            ),
            closing && closeMark(closing, look.control),
          ],
          {
            gap: 8,
            pad: [HEAD_EDGE, HEAD_EDGE, 8, HEAD_EDGE],
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        line(),
        column(body, { pad: [top, right, hasFoot ? bottom : bottom + footInset, left], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row([row([note], { grow: 1, align: "center" }), ...(actions ?? [])], {
            gap: 8,
            align: "center",
            pad: [12, CARVED, 24 + footInset, CARVED],
          }),
      ],
      {
        width,
        maxHeight,
        paint: look.surface.sheet.rest,
        element: { ...dialogElement(title, attributes), layer },
      },
    );
  };

  const titleWithin = (width = Infinity): UiTextStyle => ({
    ...type.title,
    size: TITLE_SIZES.find(({ from }) => width > from)!.size,
  });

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

  return { frame };
};

const dialogElement = (label: string, attributes?: UiElement["attributes"]): UiElement => ({
  tag: "section",
  label,
  attributes: { role: "dialog", tabindex: "-1", ...attributes },
});
