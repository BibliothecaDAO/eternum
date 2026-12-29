import { paintingSources, type Painting } from "@/three/constants/paintings";
import { MIST_HEX } from "@/tokens";

import { closeButton } from "./parts/close-button";
import { LEAST_TITLE, type UiLook } from "./ui-look";
import { sizeWithin } from "./ui-layout";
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

interface BannerArt {
  eyebrow: string;
  titleTint?: UiColor;
  artUrl?: string;
  painting?: Painting;
}

interface UiPage {
  width: number;
  height: number;
  phone: boolean;
  headInset: number;
  footInset: number;
}

const DIM: UiColor = withAlpha(colorOf(MIST_HEX.deep), 0.6);
const TALL_TITLE_ROOM = 6;
const PAGE_EDGES: UiInsets = [16, 16, 16, 16];
const PHONE_EDGES: UiInsets = [6, 6, 6, 6];

const NOTE_ROOM = 4;
const LEAST_NOTE = 96;
const FOOT_GAP = 8;
const FOOT_ROOM = 20;
const TITLE_ICON = 28;
export const HEAD_KEY = "head";
const HEAD_GAP = 8;
const PAPER = { air: 14, pad: [8, 12, 8, 12] } as const;

const isGiven = (children: UiChildren | undefined): children is UiChildren => Boolean(children?.some(Boolean));

const edgesOf = ({ phone, headInset, footInset }: UiPage): UiInsets => {
  const [top, right, bottom, left] = phone ? PHONE_EDGES : PAGE_EDGES;
  return [top + headInset, right, bottom + footInset, left];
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

export const windowsOf = (look: UiLook) => {
  const { tone } = look;
  const { rim: RIM, corner: CORNER, inside: INSIDE } = look.skin.window;

  const banner = ({
    title,
    eyebrow,
    titleTint = tone.ink,
    artUrl,
    painting = "brooding-plains",
    closing,
    width,
    height,
  }: BannerArt & {
    title: string;
    closing?: Pick<UiClosing, "label" | "close">;
    width: number;
    height: number;
  }): UiBox => {
    const side = Math.min(height, Math.floor(width / 3));
    const type = look.type;
    const style = { ...type.heading, size: width < 400 ? 21 : 24, line: width < 400 ? 25 : 29 };
    const inset = width < 400 ? 16 : 22;
    const right = artUrl ? side + inset : closing ? 54 : inset;
    const titleRoom = height - type.caps.line - 2 * inset;
    const lines = titleRoom >= style.line * 2 ? 2 : 1;
    return stack(
      [
        image(paintingSources(painting).src, width, { height, fill: true, focus: [0.5, 0.5] }),
        column([], { width, height, paint: { fill: withAlpha(tone.ground, 0.3), fillTo: tone.ground } }),
        artUrl && image(artUrl, side, { offset: [width - side - inset, height - side] }),
        column(
          [
            text(eyebrow, type.caps, tone.gold, { lines: 1, shrink: true }),
            text(title, style, titleTint, { lines, shrink: true, leastSize: LEAST_TITLE, element: { tag: "h2" } }),
          ],
          {
            width,
            height,
            justify: "end",
            pad: [0, right, Math.min(inset, Math.max(4, (height - type.caps.line - style.line) / 2)), inset],
          },
        ),
        closing && row([closeButton(look, closing.label, closing.close)], { width, justify: "end", pad: [4, 4, 0, 0] }),
        row([], { width, height: 1, offset: [0, height - 1], paint: { fill: tone.line } }),
      ],
      { width, height, key: HEAD_KEY, element: { tag: "div", dragDown: closing?.close } },
    );
  };

  const frame = ({
    banner: art,
    title,
    label = typeof title === "string" ? title : title.spoken,
    line: under,
    iconUrl,
    cue,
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
    banner?: BannerArt;
    title: string | { spoken: string };
    label?: string;
    line?: string;
    iconUrl?: string;
    cue?: UiChildren;
    closing?: UiClosing;
    over?: UiChildren;
    body: UiChildren;
    note?: UiNode;
    actions?: UiChildren;
    width?: number;
    maxHeight: number;
    layer?: UiElement["layer"];
    reading?: boolean;
    attributes?: UiElement["attributes"];
  }): UiBox => {
    if ("phone" in look && look.phone) ({ body, actions } = keepActionsOutsideScroll(body, actions));
    const air = reading ? PAPER.air : 0;
    const beside = INSIDE - air;
    const hasFoot = note !== undefined || isGiven(actions);
    const [top, , bottom] = look.window.bodyPad;
    const toEdge = isGiven(over) && !hasFoot;
    const shut = closing && closeButton(look, closing.label, closing.close);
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
      {
        gap: HEAD_GAP,
        align: "center",
        pad: [TALL_TITLE_ROOM, 0, TALL_TITLE_ROOM, 0],
      },
    );
    const head = row([{ ...named, grow: 1 }, shut], {
      key: HEAD_KEY,
      paint:
        typeof title === "string" && !iconUrl
          ? undefined
          : {
              fill: withAlpha(tone.gold, 0.22),
              fillTo: withAlpha(tone.gold, 0),
              fillAcross: true,
              radius: CORNER,
            },
      gap: HEAD_GAP,
      pad: [RIM + (shut ? 4 : 14), beside, reading ? PAPER.pad[0] : 4, CORNER - air],
      align: "center",
      element: { tag: "div", dragDown: closing?.close },
    });
    return column(
      [
        art && maxHeight >= 320 && typeof title === "string" && width !== undefined
          ? banner({
              ...art,
              title,
              closing,
              width: width - 2 * air,
              height: Math.max(56, Math.min("phone" in look && look.phone ? 104 : 134, Math.floor(maxHeight / 3))),
            })
          : head,
        isGiven(over) && column(over, { gap: 8, pad: [top, beside, reading ? PAPER.pad[0] : 0, beside] }),
        isGiven(body) &&
          column(body, {
            paint: reading ? look.surface.paper.rest : undefined,
            pad: reading ? PAPER.pad : [isGiven(over) ? 8 : top, INSIDE, hasFoot ? 8 : toEdge ? bottom : 0, INSIDE],
            scroll: {},
          }),
        hasFoot && line(),
        hasFoot && footOf(note, isGiven(actions) ? actions : undefined, width),
      ],
      {
        width,
        maxHeight,
        comesWhole: label,
        pad: reading ? [0, air, air, air] : hasFoot || toEdge ? undefined : [0, 0, isGiven(body) ? bottom : RIM + 8, 0],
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

  return { frame, banner };
};

const OPEN_SHEET_MARK = { "data-kit-sheet": "" };

const dialogElement = (label: string, attributes?: UiElement["attributes"]): UiElement => ({
  tag: "section",
  label,
  attributes: { role: "dialog", tabindex: "-1", ...attributes },
});
