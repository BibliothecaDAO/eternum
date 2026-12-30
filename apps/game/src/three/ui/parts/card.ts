import { tickUrl } from "./switch";
import { FACE_RADIUS, groundOf } from "../ui-faces";
import type { UiLook } from "../ui-look";
import {
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiChildren,
  type UiElement,
  type UiNode,
  type UiPaint,
  withAlpha,
} from "../ui-node";
import { foldOf } from "./fold";
import { LEAST } from "./whole-name";

interface UiCardOptions extends Pick<UiBox, "key" | "width"> {
  title: string;
  line?: string;
  pictureUrl?: string;
  pictureAt?: "top" | "side" | "plaque" | "compact";
  pictureSize?: number;
  pictureWhole?: boolean;
  pictureMark?: UiNode;
  pictureOnly?: boolean;
  kicker?: string;
  label?: string;
  foot?: UiNode;
  state?: "plain" | "own" | "locked";
  vivid?: boolean;
  chosen?: boolean;
  corner?: UiNode | null;
  press?: () => void;
  attributes?: UiElement["attributes"];
}

interface UiCardGridOptions {
  width: number;
  across: number;
  gap: number;
  fold?: { under: number; body: UiChildren };
}

const PICTURE_SIZE = { top: 56, side: 60, plaque: 46 } as const;
const PLAQUE_HEIGHT = 60;
const OWN_TICK = 18;
const PAD = 10;
const PICTURE_CUT = 10;
const LEAST_SIDE_PAD = 4;
const NAME_SIDE_PAD = 4;
const FOOT_GAP = 8;
const HEAD_HEIGHT = 28;
const MARK_INSET = 4;
const LOCKED = { colour: 0.45, light: 0.5 };

const lockedPicture = (url: string, size: number, { colour, light } = LOCKED): UiBox =>
  stack([
    image(url, size, { grey: true, opacity: ((1 - colour) * light) / (1 - colour * light) }),
    image(url, size, { opacity: colour * light }),
  ]);

export const cardsOf = (look: UiLook) => {
  const { type, tone } = look;

  const card = (options: UiCardOptions): UiBox => {
    const { key, width, press, chosen } = options;
    const paint = faceOf(options);
    const inside = drawnAt[options.pictureAt ?? "top"](options);
    const hover = press && !chosen ? groundOf(look, true).hover : undefined;
    return { ...inside, key, width, paint, hover, element: elementOf(options) };
  };

  const faceOf = ({ state, chosen, press }: UiCardOptions): UiPaint => {
    const face = groundOf(look, press !== undefined);
    if (chosen) return face.chosen;
    if (state === "own") {
      return { fill: withAlpha(tone.good, 0.22), border: tone.good, borderWidth: 1, radius: FACE_RADIUS };
    }
    if (state === "locked") return face.off;
    return face.rest;
  };

  const underPicture = (options: UiCardOptions): UiBox => {
    const { foot, ...told } = options;
    return column(
      [
        column([cornered(options), !options.pictureOnly && wordsOf(told, "center")], {
          gap: 4,
          pad: [0, PAD, 0, PAD],
          leastSidePad: LEAST_SIDE_PAD,
        }),
        foot && row([{ ...foot, grow: 1 }], { pad: [0, PAD, 0, PAD], leastSidePad: LEAST_SIDE_PAD }),
      ],
      { gap: FOOT_GAP, justify: "between", pad: [PAD, 0, PAD, 0] },
    );
  };

  const cornered = (options: UiCardOptions): UiBox | false => {
    const head = headOf(options);
    const picture = pictureOf(options, PICTURE_SIZE.top);
    if (!picture) return head;
    const over = head && { ...head, height: 0, offset: [0, -(options.pictureSize ?? PICTURE_SIZE.top)] as const };
    return column([row([picture], { justify: "center" }), over]);
  };

  const onPlaque = (options: UiCardOptions): UiBox => {
    const { title, line, state } = options;
    const isShut = state === "locked";
    return row(
      [
        pictureOf(options, PICTURE_SIZE.plaque),
        column([
          text(title, type.heading, isShut ? tone.muted : tone.gold, { lines: 1 }),
          line !== undefined && text(line, type.label, isShut ? tone.muted : tone.ink, { lines: 1 }),
        ]),
      ],
      { height: PLAQUE_HEIGHT, gap: 8, pad: [0, PAD, 0, 6], align: "center" },
    );
  };

  const besidePicture = (options: UiCardOptions): UiBox => {
    const { title, kicker, line, foot, corner, pictureSize = PICTURE_SIZE.side, pictureMark } = options;
    const head = row(
      [
        row(
          [
            kicker !== undefined && text(kicker, type.badge, withAlpha(tone.ink, 0.7)),
            text(title, type.heading, tone.ink, { shrink: true }),
          ],
          { grow: 1, gap: PAD, align: "center" },
        ),
        corner,
      ],
      {
        gap: 6,
        align: "center",
        pad: [3, PAD, 3, PAD],
      },
    );
    const inside = row(
      [
        sidePicture(options, pictureSize),
        pictureMark && overPictureFoot(pictureMark, pictureSize),
        column(
          [
            head,
            column([line !== undefined && text(line, type.label, tone.ink), foot], { gap: 4, pad: [4, PAD, 8, PAD] }),
          ],
          { grow: 1 },
        ),
      ],
      { align: "stretch", grow: 1, clipped: true, paint: { radius: FACE_RADIUS } },
    );
    return row([inside], { align: "stretch" });
  };

  const sidePicture = ({ pictureUrl, pictureWhole }: UiCardOptions, size: number): UiBox => {
    const filling = pictureWhole ? undefined : { height: 0, fill: true, cut: PICTURE_CUT };
    return row([pictureUrl !== undefined && image(pictureUrl, size, filling)], {
      width: size,
      align: pictureWhole ? "center" : "stretch",
    });
  };

  const compact = (options: UiCardOptions): UiBox => {
    const { title, corner, foot, state } = options;
    return column(
      [
        row([pictureOf(options, 22), corner], { align: "center", justify: "center", gap: 2 }),
        text(title, type.labelStrong, state === "locked" ? tone.muted : tone.ink, {
          align: "center",
          lines: 2,
          leastSize: LEAST,
          leastBrokenSize: 10,
        }),
        foot,
      ],
      { align: "center", justify: "center", pad: [4, 2, 4, 2], gap: 4 },
    );
  };

  const drawnAt = { compact, top: underPicture, side: besidePicture, plaque: onPlaque };

  const headOf = ({ corner, state, pictureOnly }: UiCardOptions): UiBox | false =>
    (corner !== undefined || state === "own") &&
    row([corner ?? image(tickUrl(tone.ink), OWN_TICK)], {
      height: HEAD_HEIGHT,
      align: "start",
      justify: "end",
      pad: pictureOnly ? undefined : [4, PAD, 0, 0],
    });

  const pictureOf = ({ pictureUrl, pictureSize, state, vivid }: UiCardOptions, usual: number): UiNode | undefined => {
    if (pictureUrl === undefined) return undefined;
    const size = pictureSize ?? usual;
    return state === "locked" && !vivid ? lockedPicture(pictureUrl, size) : image(pictureUrl, size);
  };

  const wordsOf = ({ title, line, foot, state }: UiCardOptions, align: "start" | "center"): UiBox => {
    return column(
      [
        column(
          [
            text(title, type.labelStrong, state === "locked" ? tone.muted : tone.ink, {
              align,
              leastSize: type.labelStrong.size,
              leastBrokenSize: LEAST,
            }),
          ],
          { pad: [0, NAME_SIDE_PAD, 0, NAME_SIDE_PAD] },
        ),
        line !== undefined && text(line, type.labelLight, tone.muted, { align }),
        foot && row([{ ...foot, grow: 1 }]),
      ],
      { gap: 2 },
    );
  };

  const cardGrid = (cards: readonly UiBox[], { width, across, gap, fold }: UiCardGridOptions): UiBox => {
    const cardWidth = (width - gap * (across - 1)) / across;
    const lines = Array.from({ length: Math.ceil(cards.length / across) }, (_, line) =>
      cards.slice(line * across, (line + 1) * across),
    );
    return column(
      lines.map((line, at) => {
        const inLine = line.map((each) => ({ ...each, width: cardWidth }));
        const cardsInLine = row(inLine, { gap, align: "stretch" });
        const opensHere = fold && Math.floor(fold.under / across) === at;
        return opensHere ? column([cardsInLine, foldOf(look).foldBody(fold.body)]) : cardsInLine;
      }),
      { gap },
    );
  };

  return { card, cardGrid };
};

const overPictureFoot = (mark: UiNode, pictureSize: number): UiBox =>
  stack([row([mark], { width: pictureSize, justify: "end", offset: [-pictureSize - MARK_INSET, -MARK_INSET] })], {
    width: 0,
    align: "end",
  });

const elementOf = ({ press, chosen = false, title, pictureOnly, label, attributes }: UiCardOptions): UiElement => {
  if (!press) return { tag: "article", label: label ?? title, attributes };
  return {
    tag: "button",
    label: label ?? (pictureOnly ? title : undefined),
    press,
    attributes: { "aria-pressed": String(chosen), ...attributes },
  };
};
