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
} from "./ui-node";

interface UiPage {
  width: number;
  height: number;
  phone: boolean;
  headInset: number;
  footInset: number;
}

const DIM: UiColor = [0, 0, 0, 0.6];
const PAGE_EDGES: UiInsets = [16, 16, 16, 16];
const PHONE_EDGES: UiInsets = [10, 10, 14, 10];

const ROOM = 4;
const TITLE_ICON = 34;

const isGiven = (children: UiChildren | undefined): children is UiChildren => Boolean(children?.some(Boolean));

const edgesOf = ({ phone, headInset, footInset }: UiPage): UiInsets => {
  const [top, right, bottom, left] = phone ? PHONE_EDGES : PAGE_EDGES;
  return [top + headInset, right, bottom + footInset, left];
};

export const overPage = (page: UiPage, dialog: UiBox, close?: () => void): UiBox => {
  const { width, height, phone } = page;
  return stack([dialog], {
    key: `over-${dialog.element?.label}`,
    width,
    height,
    pad: edgesOf(page),
    align: phone ? "end" : "center",
    justify: "center",
    paint: { fill: DIM },
    element: { tag: "div", layer: { modal: true, close } },
  });
};

type DrawIconButton = (label: string, iconUrl: string, press: () => void) => UiBox;

export const windowsOf = (look: UiLook, iconButton: DrawIconButton) => {
  const { tone } = look;
  const edge = look.frame.sheet.edge + ROOM;
  const carved = look.frame.sheet.corner + ROOM;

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
    layer?: UiElement["layer"];
    attributes?: UiElement["attributes"];
  }): UiBox => {
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, right, bottom, left] = look.window.bodyPad;
    return column(
      [
        row(
          [
            closing && column([], { width: look.control }),
            row(
              [
                iconUrl && image(iconUrl, TITLE_ICON),
                text(title, look.windowTitle(width ?? Infinity), tone.gold, {
                  align: "center",
                  element: { tag: "h2" },
                  lines: 2,
                  shrink: true,
                }),
                ...(cue ?? []),
              ],
              { grow: 1, gap: 8, align: "center", justify: "center" },
            ),
            closing && iconButton(closing.label, closing.iconUrl, closing.close),
          ],
          {
            gap: 8,
            pad: [edge, edge, 8, edge],
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        line(),
        column(body, { pad: [top, right, hasFoot ? bottom : bottom - edge, left], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row([note && column([note], { grow: 1 }), isGiven(actions) && actionRow(actions, !note)], {
            gap: 8,
            align: "center",
            pad: [12, carved, edge + 10, carved],
          }),
      ],
      {
        width,
        maxHeight,
        pad: hasFoot ? undefined : [0, 0, edge, 0],
        paint: look.surface.sheet.rest,
        element: { ...dialogElement(label, { ...OPEN_SHEET_MARK, ...attributes }), layer },
      },
    );
  };

  const isAlone = (actions: UiChildren): boolean => actions.filter(Boolean).length === 1;

  const actionRow = (actions: UiChildren, wholeFoot: boolean): UiBox => {
    if (wholeFoot && isAlone(actions)) return column(actions, { grow: 1 });
    return row(actions, { gap: 8, align: "center", justify: "end", wrap: wholeFoot, grow: wholeFoot ? 1 : undefined });
  };

  const line = (): UiBox => column([], { height: 1, paint: { fill: tone.divider } });

  return { frame };
};

const OPEN_SHEET_MARK = { "data-kit-sheet": "" };

const dialogElement = (label: string, attributes?: UiElement["attributes"]): UiElement => ({
  tag: "section",
  label,
  attributes: { role: "dialog", tabindex: "-1", ...attributes },
});
