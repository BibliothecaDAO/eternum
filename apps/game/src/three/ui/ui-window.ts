import { MIST_HEX } from "@/tokens";

import type { UiLook } from "./ui-look";
import type { UiMistTint } from "./ui-mist-look";
import {
  colorOf,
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
  withAlpha,
} from "./ui-node";

interface UiPage {
  width: number;
  height: number;
  phone: boolean;
  headInset: number;
  footInset: number;
}

const DIM: UiColor = withAlpha(colorOf(MIST_HEX.surface.deep), 0.6);
const VEIL_RADIUS = 24;
const PAGE_EDGES: UiInsets = [16, 16, 16, 16];
const PHONE_EDGES: UiInsets = [6, 6, 6, 6];

const ROOM = 8;
const SIDE = 14;
const TITLE_ICON = 28;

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
  const carved = look.frame.sheet.corner + SIDE;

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
    mist = "surface",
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
    mist?: UiMistTint;
    attributes?: UiElement["attributes"];
  }): UiBox => {
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, right, bottom, left] = look.window.bodyPad;
    return column(
      [
        row(
          [
            row(
              [
                iconUrl && image(iconUrl, TITLE_ICON),
                text(title, look.windowTitle(width ?? Infinity), tone.ink, {
                  align: "start",
                  element: { tag: "h2" },
                  lines: 2,
                  shrink: true,
                }),
                ...(cue ?? []),
              ],
              { grow: 1, gap: 8, align: "center" },
            ),
            closing && iconButton(closing.label, closing.iconUrl, closing.close),
          ],
          {
            gap: 8,
            pad: [edge, edge, 4, carved],
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        column(body, { pad: [top, right, hasFoot ? bottom : bottom - edge, left], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row([note && column([note], { grow: 1 }), isGiven(actions) && actionRow(actions, !note)], {
            gap: 8,
            align: "center",
            pad: [8, carved, edge + 4, carved],
          }),
      ],
      {
        width,
        maxHeight,
        pad: hasFoot ? undefined : [0, 0, edge, 0],
        paint: {
          letters: look.surface.sheet.rest.letters,
          radius: VEIL_RADIUS,
          mist: { tint: mist, on: "veil" },
        },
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
