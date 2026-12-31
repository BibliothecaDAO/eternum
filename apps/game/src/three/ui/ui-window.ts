import { DESKTOP_WINDOW_EDGE, MIST_HEX } from "@/tokens";

import { courtArt } from "./parts/court";
import { closeButton } from "./parts/close-button";
import { FINGER_PRESS, type UiLook } from "./ui-look";

import { sizeWithin } from "./ui-layout";
import {
  colorOf,
  image,
  text,
  column,
  row,
  stack,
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

const DIM: UiColor = withAlpha(colorOf(MIST_HEX.deep), 0.6);
export const matchHeaderHeight = (phone: boolean) => (phone ? 45 : 53);
const NOTE_ROOM = 4;
const LEAST_NOTE = 96;
const FOOT_GAP = 8;
const FOOT_ROOM = 20;

const PAPER = { air: 14, pad: [8, 12, 8, 12] } as const;

const isGiven = (children: UiChildren | undefined): children is UiChildren => Boolean(children?.some(Boolean));

const edgesOf = ({ phone, headInset, footInset }: UiPage): UiInsets => {
  const edge = phone ? 6 : DESKTOP_WINDOW_EDGE;
  return [edge + headInset, edge, edge + footInset, edge];
};

export const overPage = (page: UiPage, dialog: UiBox, close?: () => void, modal = true): UiBox => {
  const { width, height, phone } = page;
  const layer = { modal, close };
  const standing = modal ? dialog : { ...dialog, element: { ...dialog.element!, layer } };
  return stack([standing], {
    key: `over-${dialog.element?.label}`,
    width,
    height,
    pad: edgesOf(page),
    align: phone ? "end" : "start",
    justify: phone ? "center" : "end",
    paint: phone && modal ? { fill: DIM } : undefined,
    element: modal ? { tag: "div", layer } : undefined,
  });
};

export const hungUnder = (
  { width, height, headInset, footInset }: UiPage,
  dialog: UiBox,
  { top, side }: { top: number; side: number },
  close?: () => void,
): UiBox =>
  stack([dialog], {
    key: `under-${dialog.element?.label}`,
    width,
    height,
    pad: [headInset + top, side, footInset, side],
    justify: "end",
    element: { tag: "div", layer: { modal: true, close } },
  });

export const onItsSeat = (dialog: UiBox): UiBox => ({ ...dialog, paint: undefined });

const isAction = (node: UiNode) => node.kind === "box" && node.action;
function keepActionsOutsideScroll(body: UiChildren, actions: UiChildren | undefined) {
  const fixed: UiNode[] = [];
  const middle = (node: UiNode): UiNode | null => {
    if (node.kind !== "box") return node;
    if (node.action || (node.axis === "row" && node.children.length && node.children.every(isAction))) {
      fixed.push(node);
      return null;
    }
    if (node.axis !== "column") return node;
    const before = fixed.length;
    const children = node.children.map(middle);
    if (before === fixed.length) return node;
    const kept = children.filter((child) => child !== null);
    return kept.length ? { ...node, children: kept } : null;
  };
  const content = body.map((node) => node && middle(node));
  return { body: content, actions: fixed.length ? [...fixed, ...(actions ?? [])] : actions };
}

export const windowsOf = (look: UiLook, titleOf: (value: string) => UiBox) => {
  const { tone } = look;
  const { rim: RIM, corner: CORNER, inside: INSIDE } = look.skin.window;

  const sheetTools = (context: UiNode | undefined, close: UiClosing | undefined, top: number) => {
    if (!context && !close) return null;
    const grip = () =>
      row([row([], { width: 40, height: 4, paint: { fill: tone.muted } })], {
        justify: "center",
        grow: 1,
        pad: [0, 0, 0, FINGER_PRESS - INSIDE],
      });
    return row(
      [context ? column([context], { grow: 1 }) : grip(), close && closeButton(look, close.label, close.close)],
      {
        align: "center",
        gap: 8,
        pad: [close ? 8 : top, close ? 8 : INSIDE, 0, INSIDE],
        element: { tag: "div", dragDown: close?.close },
      },
    );
  };

  const frame = ({
    context,
    title: label,
    iconUrl = courtArt.SUN,
    heading = label,
    status,
    back,
    fullHeight,
    phone = "phone" in look && look.phone === true,
    closing,
    over,
    body,
    note,
    actions,
    width,
    maxHeight,
    layer,
    reading = false,
    attributes,
  }: {
    context?: UiNode;
    iconUrl?: string;
    heading?: string;
    status?: UiNode;
    back?: UiNode;
    fullHeight?: boolean;
    phone?: boolean;
    title: string;
    closing?: UiClosing;
    over?: UiChildren;
    body: UiChildren;
    note?: UiNode;
    actions?: UiChildren;
    width: number;
    maxHeight: number;
    layer?: UiElement["layer"];
    reading?: boolean;
    attributes?: UiElement["attributes"];
  }): UiBox => {
    if ("phone" in look && look.phone) ({ body, actions } = keepActionsOutsideScroll(body, actions));
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, , bottom] = look.window.bodyPad;
    const toEdge = isGiven(over) && !hasFoot;
    const match = "phone" in look;
    const tools = match
      ? column([
          row(
            [
              back ?? image(iconUrl, 20),
              text(heading, look.windowTitle(width), tone.gold, {
                grow: 1,
                shrink: true,
                lines: 1,
                element: { tag: "h2" },
              }),
              status,
              closing && closeButton(look, closing.label, closing.close),
            ],
            {
              height: matchHeaderHeight(phone) - 1,
              align: "center",
              gap: 8,
              pad: [0, 6, 0, INSIDE],
              element: { tag: "div", dragDown: closing?.close },
            },
          ),
          row([], { height: 1, paint: { fill: look.surface.pane.rest.border } }),
        ])
      : sheetTools(context ?? (phone ? undefined : titleOf(label)), phone ? closing : undefined, top);
    const inset = tools ? 4 : top;
    return column(
      [
        tools,
        match && context && column([context], { pad: [8, INSIDE, 0, INSIDE] }),
        isGiven(over) && column(over, { width, gap: 8, pad: [inset, INSIDE, reading ? PAPER.pad[0] : 0, INSIDE] }),
        isGiven(body) &&
          column(body, {
            width: reading ? width - 2 * PAPER.air : undefined,
            paint: reading ? look.surface.paper.rest : undefined,
            pad: reading ? PAPER.pad : [isGiven(over) ? 8 : inset, INSIDE, hasFoot ? 8 : toEdge ? bottom : 0, INSIDE],
            scroll: {},
          }),
        hasFoot && line(),
        hasFoot && footOf(note, isGiven(actions) ? actions : undefined, width),
      ],
      {
        width,
        maxHeight,
        height: fullHeight ? maxHeight : undefined,
        comesWhole: label,
        align: reading ? "center" : "stretch",
        pad: reading
          ? [tools || isGiven(over) ? 0 : PAPER.air, 0, PAPER.air, 0]
          : hasFoot || toEdge
            ? undefined
            : [0, 0, isGiven(body) ? bottom : RIM + 8, 0],
        paint: look.surface.pane.rest,
        element: { ...dialogElement(label, { ...OPEN_SHEET_MARK, ...attributes }), layer },
      },
    );
  };

  const footOf = (note: UiNode | undefined, actions: UiChildren | undefined, width = Infinity): UiBox => {
    const side = note ? INSIDE : CORNER;
    const pad: UiInsets = [8, side, RIM + FOOT_ROOM, side];
    if (!note) return row([actions && actionRow(actions, true)], { pad });
    const said = column([note], { grow: 1, pad: [NOTE_ROOM, 0, NOTE_ROOM, 0] });
    if (!actions) return row([said], { align: "center", pad });
    const beside = actionRow(actions, false);
    const left = width - 2 * side - FOOT_GAP - sizeWithin(beside, Infinity).width;
    return left < LEAST_NOTE
      ? column([said, actionRow(actions, true)], { gap: 4, pad })
      : row([said, beside], { gap: FOOT_GAP, align: "center", pad });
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
