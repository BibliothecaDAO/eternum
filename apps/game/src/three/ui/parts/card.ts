import { tickUrl } from "./switch";
import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  blend,
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiPaint,
  withAlpha,
} from "../ui-node";

interface UiCardOptions extends Pick<UiBox, "key" | "width"> {
  title: string;
  line?: string;
  pictureUrl?: string;
  pictureAt?: "top" | "behind" | "side" | "plaque";
  pictureSize?: number;
  pictureMark?: UiNode;
  kicker?: string;
  label?: string;
  foot?: UiNode;
  tint?: UiTint;
  state?: "plain" | "own" | "locked";
  vivid?: boolean;
  chosen?: boolean;
  inPanel?: boolean;
  corner?: UiNode | null;
  press?: () => void;
  attributes?: UiElement["attributes"];
}

interface UiCardGridOptions {
  width: number;
  across: number;
  gap: number;
  leastHeight?: number;
}

const PICTURE_SIZE = { top: 56, behind: 220, side: 60, plaque: 46 } as const;
const PLAQUE_HEIGHT = 60;
const FRAME = 6;
const OWN_TICK = 18;
const CLEAR_OF_CARVING = [4, 10, 0, 0] as const;
const CARVED_ROUND = 14;
const PAD = 10;
const LEAST_SIDE_PAD = 4;
const FOOT_GAP = 8;
const PAD_ON_PICTURE = 20;
const HEAD_HEIGHT = 28;
const EDGE = 1.5;
const MARK_INSET = 4;
const NIGHT: UiColor = [0, 0, 0, 1];
const LOCKED = { colour: 0.45, light: 0.5 };
const BEHIND_WORDS = 0.85;

const lockedPicture = (url: string, size: number, { colour, light } = LOCKED): UiBox =>
  stack([
    image(url, size, { grey: true, opacity: ((1 - colour) * light) / (1 - colour * light) }),
    image(url, size, { opacity: colour * light }),
  ]);

export const cardsOf = (look: UiLook) => {
  const { type, tone, radius } = look;

  const card = (options: UiCardOptions): UiBox => {
    const { key, width, press, chosen, inPanel } = options;
    const paint = faceOf(options);
    const inside = drawnAt[options.pictureAt ?? "top"](options);
    const hover = press && !chosen ? look.surface[inPanel ? "quiet" : "card"].hover : undefined;
    return { ...inside, key, width, paint, hover, element: elementOf(options) };
  };

  const faceOf = ({ state, chosen, tint, pictureAt, inPanel }: UiCardOptions): UiPaint => {
    const color = tint && tintOf(look, tint);
    if (color && pictureAt === "side")
      return {
        ...look.surface.card.rest,
        glow: { color: withAlpha(color, 0.38), radius: 22 },
      };
    const face = look.surface[inPanel ? "quiet" : "card"];
    if (chosen) return face.chosen;
    if (state === "locked") return face.off;
    return face.rest;
  };

  const underPicture = (options: UiCardOptions): UiBox => {
    const { foot, ...told } = options;
    return column(
      [
        column([cornered(options), wordsOf(told, "center")], {
          gap: 4,
          pad: [0, PAD, 0, PAD],
          leastSidePad: options.line === undefined ? LEAST_SIDE_PAD : undefined,
        }),
        foot && row([{ ...foot, grow: 1 }], { pad: [0, PAD, 0, PAD] }),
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

  const overPicture = (options: UiCardOptions): UiBox => {
    const { pictureUrl, pictureSize = PICTURE_SIZE.behind, state } = options;
    const shape = { grow: 1, height: pictureSize };
    const pad = PAD_ON_PICTURE;
    return stack(
      [
        pictureUrl !== undefined &&
          image(pictureUrl, 0, {
            ...shape,
            fill: true,
            radius: radius.panel,
            opacity: BEHIND_WORDS,
            grey: state === "locked",
          }),
        column([], {
          ...shape,
          paint: { fill: withAlpha(tone.surface, 0), fillTo: tone.surface },
        }),
        column([headOf(options), wordsOf(options, "start")], { grow: 1, gap: 8, pad: [pad, pad, pad, pad] }),
      ],
      { align: "end", pad: [FRAME, FRAME, FRAME, FRAME] },
    );
  };

  const besidePicture = (options: UiCardOptions): UiBox => {
    if (options.tint) return besideColouredPicture(options, tintOf(look, options.tint));
    const { pictureUrl, pictureSize = PICTURE_SIZE.side } = options;
    return row(
      [
        pictureUrl !== undefined && image(pictureUrl, pictureSize, { radius: radius.control }),
        { ...wordsOf(options, "start"), grow: 1 },
      ],
      { gap: PAD, align: "start", pad: [PAD, PAD, PAD, PAD] },
    );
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
      { height: PLAQUE_HEIGHT, gap: 8, pad: [0, 16, 0, 12], align: "center" },
    );
  };

  const besideColouredPicture = (options: UiCardOptions, color: UiColor): UiBox => {
    const { title, kicker, line, foot, corner, pictureUrl, pictureSize = PICTURE_SIZE.side, pictureMark } = options;
    const head = row(
      [
        row(
          [
            kicker !== undefined && text(kicker.toUpperCase(), type.badge, withAlpha(tone.ink, 0.7)),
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
        paint: { fill: blend(NIGHT, color, 0.6), fillTo: withAlpha(blend(NIGHT, color, 0.3), 0.65), fillAcross: true },
      },
    );
    const picture = pictureUrl !== undefined && image(pictureUrl, pictureSize, { height: 0, fill: true });
    const inside = row(
      [
        row([picture], {
          width: pictureSize,
          align: "stretch",
          paint: { fill: blend(tone.surface, color, 0.55), fillTo: blend(tone.raised, color, 0.2) },
        }),
        pictureMark && overPictureFoot(pictureMark, pictureSize),
        column([], { width: EDGE, paint: { fill: color } }),
        column(
          [
            head,
            column([line !== undefined && text(line, type.label, tone.ink), foot], { gap: 4, pad: [4, PAD, 8, PAD] }),
          ],
          { grow: 1 },
        ),
      ],
      { align: "stretch", grow: 1, clipped: true, paint: { radius: CARVED_ROUND } },
    );
    return row([inside], { align: "stretch", pad: [FRAME, FRAME, FRAME, FRAME] });
  };

  const drawnAt = { top: underPicture, behind: overPicture, side: besidePicture, plaque: onPlaque };

  const headOf = ({ corner, state }: UiCardOptions): UiBox | false =>
    (corner !== undefined || state === "own") &&
    row([corner ?? image(tickUrl(tone.ink), OWN_TICK)], {
      height: HEAD_HEIGHT,
      align: "start",
      justify: "end",
      pad: CLEAR_OF_CARVING,
    });

  const pictureOf = ({ pictureUrl, pictureSize, state, vivid }: UiCardOptions, usual: number): UiNode | undefined => {
    if (pictureUrl === undefined) return undefined;
    const size = pictureSize ?? usual;
    return state === "locked" && !vivid ? lockedPicture(pictureUrl, size) : image(pictureUrl, size);
  };

  const wordsOf = ({ title, line, foot, state, pictureAt }: UiCardOptions, align: "start" | "center"): UiBox => {
    const besideLine = line === undefined ? type.labelLight : type.labelStrong;
    const titleLetters = pictureAt === "behind" ? type.heading : besideLine;
    return column(
      [
        text(title, titleLetters, state === "locked" ? tone.muted : tone.ink, { align }),
        line !== undefined && text(line, type.labelLight, tone.muted, { align }),
        foot && row([{ ...foot, grow: 1 }], { pad: [pictureAt === "behind" ? PAD : 0, 0, 0, 0] }),
      ],
      { gap: 2 },
    );
  };

  const cardGrid = (cards: readonly UiBox[], { width, across, gap, leastHeight = 0 }: UiCardGridOptions): UiBox => {
    const cardWidth = (width - gap * (across - 1)) / across;
    const lines = Array.from({ length: Math.ceil(cards.length / across) }, (_, line) =>
      cards.slice(line * across, (line + 1) * across),
    );
    return column(
      lines.map((line) => {
        const inLine = line.map((each) => ({ ...each, width: cardWidth }));
        const leastTall = column([], { width: 0, height: leastHeight });
        return row([leastTall, row(inLine, { gap, align: "stretch" })], { align: "stretch" });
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

const elementOf = ({ press, chosen = false, title, label, attributes }: UiCardOptions): UiElement => {
  if (!press) return { tag: "article", label: label ?? title, attributes };
  return { tag: "button", label, press, attributes: { "aria-pressed": String(chosen), ...attributes } };
};
