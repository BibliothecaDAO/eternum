import { MIST_HEX } from "@/tokens";

import { WINDOW_CLEAR, WINDOW_PANEL } from "../constants/kit-pictures";
import { closeButton } from "./parts/close-button";
import type { UiLook } from "./ui-look";
import type { UiMist, UiMistTint } from "./ui-mist-look";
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
const STONE: UiColor = colorOf(MIST_HEX.surface.deep);
const { rim: RIM, corner: CORNER, inside: INSIDE } = WINDOW_CLEAR;
const PAGE_EDGES: UiInsets = [16, 16, 16, 16];
const PHONE_EDGES: UiInsets = [6, 6, 6, 6];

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

export const windowsOf = (look: UiLook) => {
  const { tone } = look;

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
    mistUntil,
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
    mistUntil?: UiMist["until"];
    attributes?: UiElement["attributes"];
  }): UiBox => {
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, , bottom] = look.window.bodyPad;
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
            closing && closeButton(closing.label, closing.close),
          ],
          {
            gap: 8,
            pad: [RIM + 4, INSIDE, 4, CORNER],
            align: "center",
            element: { tag: "div", dragDown: closing?.close },
          },
        ),
        column(body, { pad: [top, INSIDE, bottom, INSIDE], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row([note && column([note], { grow: 1 }), isGiven(actions) && actionRow(actions, !note)], {
            gap: 8,
            align: "center",
            pad: [8, CORNER, RIM + 8, CORNER],
          }),
      ],
      {
        width,
        maxHeight,
        pad: hasFoot ? undefined : [0, 0, RIM, 0],
        paint: {
          letters: look.surface.sheet.rest.letters,
          fill: STONE,
          rendered: WINDOW_PANEL,
          mist: { tint: mist, on: "panel", until: mistUntil },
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

  const line = (): UiBox =>
    row([column([], { height: 1, grow: 1, paint: { fill: tone.divider } })], { pad: [0, INSIDE, 0, INSIDE] });

  return { frame };
};

const OPEN_SHEET_MARK = { "data-kit-sheet": "" };

const dialogElement = (label: string, attributes?: UiElement["attributes"]): UiElement => ({
  tag: "section",
  label,
  attributes: { role: "dialog", tabindex: "-1", ...attributes },
});
