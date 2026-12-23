import { MIST_HEX } from "@/tokens";

import { placePicture } from "../constants/kit-pictures";
import { closeButton } from "./parts/close-button";
import { FINGER_PRESS, LEAST_TITLE, type UiLook } from "./ui-look";
import { HEAD_KEY } from "./ui-mist-memory";
import { UI_SKIN } from "./ui-skin";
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
const { rim: RIM, corner: CORNER, inside: INSIDE } = UI_SKIN.window;
const PAGE_EDGES: UiInsets = [16, 16, 16, 16];
const PHONE_EDGES: UiInsets = [6, 6, 6, 6];

const NOTE_ROOM = 4;
const TITLE_ICON = 28;
const HEAD_GAP = 8;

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

interface UiWayBack {
  label: string;
  press: () => void;
}

const BACK_ARROW = 28;

export const windowsOf = (look: UiLook) => {
  const { tone } = look;

  const frame = ({
    title,
    label = typeof title === "string" ? title : title.spoken,
    line: under,
    iconUrl,
    cue,
    back,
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
    title: string | { spoken: string };
    label?: string;
    line?: string;
    iconUrl?: string;
    cue?: UiChildren;
    back?: UiWayBack;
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
    const [top, , bottom] = look.window.bodyPad;
    const shut = closing && closeButton(closing.label, closing.close);
    const heading =
      typeof title === "string" &&
      text(title, look.windowTitle(width ?? Infinity), tone.ink, {
        align: "start",
        element: { tag: "h2" },
        lines: 2,
        shrink: true,
        leastSize: LEAST_TITLE,
      });
    const named = row(
      [
        iconUrl && image(iconUrl, TITLE_ICON),
        under === undefined
          ? heading
          : column([heading, text(under, look.type.label, tone.muted, { lines: 1 })], { shrink: true }),
        ...(cue ?? []),
      ],
      { gap: HEAD_GAP, align: "center" },
    );
    const head = row([back && backButton(back), { ...named, grow: 1 }, shut], {
      key: HEAD_KEY,
      gap: HEAD_GAP,
      pad: [RIM + (shut ? 4 : 14), INSIDE, 4, CORNER],
      align: "center",
      element: { tag: "div", dragDown: closing?.close },
    });
    return column(
      [
        head,
        isGiven(body) && column(body, { pad: [top, INSIDE, hasFoot ? 8 : RIM, INSIDE], scroll: {} }),
        hasFoot && line(),
        hasFoot &&
          row(
            [
              note && column([note], { grow: 1, pad: [NOTE_ROOM, 0, NOTE_ROOM, 0] }),
              isGiven(actions) && actionRow(actions, !note),
            ],
            {
              gap: 8,
              align: "center",
              pad: [8, CORNER, RIM + 12, CORNER],
            },
          ),
      ],
      {
        width,
        maxHeight,
        pad: hasFoot ? undefined : [0, 0, isGiven(body) ? bottom : RIM + 8, 0],
        paint: {
          ...look.surface.sheet.rest,
          mist: { tint: mist, on: "panel" },
        },
        element: { ...dialogElement(label, { ...OPEN_SHEET_MARK, ...attributes }), layer },
      },
    );
  };

  const backButton = ({ label, press }: UiWayBack): UiBox =>
    row([image(placePicture("back"), BACK_ARROW)], {
      width: FINGER_PRESS,
      height: FINGER_PRESS,
      align: "center",
      justify: "center",
      paint: { fill: withAlpha(look.hover, 0), radius: Infinity },
      hover: { fill: look.hover, radius: Infinity },
      element: { tag: "button", label, press },
    });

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
