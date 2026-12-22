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
  pictureAt?: "top" | "behind" | "side";
  pictureSize?: number;
  pictureMark?: UiNode;
  kicker?: string;
  label?: string;
  foot?: UiNode;
  tint?: UiTint;
  state?: "plain" | "own" | "locked";
  chosen?: boolean;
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

const PICTURE_SIZE = { top: 56, behind: 220, side: 60 } as const;
const PAD = 10;
const LEAST_SIDE_PAD = 0;
const PAD_ON_PICTURE = 20;
const HEAD_HEIGHT = 28;
const EDGE = 1.5;
const MARK_INSET = 4;
const NIGHT: UiColor = [0, 0, 0, 1];
const LOCKED = { colour: 0.45, light: 0.5 };
const BEHIND_WORDS = 0.85;

export const lockedPicture = (url: string, size: number, { colour, light } = LOCKED): UiBox =>
  stack([
    image(url, size, { grey: true, opacity: ((1 - colour) * light) / (1 - colour * light) }),
    image(url, size, { opacity: colour * light }),
  ]);

export const cardsOf = (look: UiLook) => {
  const { type, tone, radius } = look;

  const card = (options: UiCardOptions): UiBox => {
    const { key, width, press, chosen } = options;
    const paint = faceOf(options);
    const inside = drawnAt[options.pictureAt ?? "top"](options);
    const hover = press && { border: chosen ? paint.border : tone.lineStrong };
    return { ...inside, key, width, paint, hover, element: elementOf(options) };
  };

  const faceOf = ({ state, chosen, tint, pictureAt }: UiCardOptions): UiPaint => {
    const color = tint && tintOf(look, tint);
    const own = state === "own" ? (color ?? tone.good) : null;
    if (color && pictureAt === "side")
      return {
        fill: blend(tone.surface, color, 0.3),
        fillTo: blend(tone.raised, color, 0.12),
        border: withAlpha(color, 0.85),
        borderWidth: EDGE,
        radius: radius.control,
        shadow: 24,
        glow: { color: withAlpha(color, 0.38), radius: 22 },
      };
    const border = color ? withAlpha(color, 0.45) : tone.line;
    return {
      fill: own ? blend(tone.raised, own, 0.06) : tone.raised,
      border: chosen ? (color ?? tone.gold) : (own ?? border),
      borderWidth: chosen ? 2 : 1,
      radius: pictureAt === "behind" ? radius.panel : radius.control,
    };
  };

  const underPicture = (options: UiCardOptions): UiBox => {
    const picture = pictureOf(options, PICTURE_SIZE.top);
    return column([headOf(options), picture && row([picture], { justify: "center" }), wordsOf(options, "center")], {
      gap: 4,
      pad: [PAD, PAD, PAD, PAD],
      leastSidePad: options.line === undefined ? LEAST_SIDE_PAD : undefined,
    });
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
          paint: { ...faceOf(options), fill: withAlpha(tone.surface, 0), fillTo: tone.surface },
        }),
        column([headOf(options), wordsOf(options, "start")], { grow: 1, gap: 8, pad: [pad, pad, pad, pad] }),
      ],
      { align: "end" },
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
    return row(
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
      { align: "stretch", pad: [EDGE, EDGE, EDGE, EDGE] },
    );
  };

  const drawnAt = { top: underPicture, behind: overPicture, side: besidePicture };

  const headOf = ({ corner }: UiCardOptions): UiBox | false =>
    corner !== undefined && row([corner], { height: HEAD_HEIGHT, align: "start", justify: "end" });

  const pictureOf = ({ pictureUrl, pictureSize, state }: UiCardOptions, usual: number): UiNode | undefined => {
    if (pictureUrl === undefined) return undefined;
    const size = pictureSize ?? usual;
    return state === "locked" ? lockedPicture(pictureUrl, size) : image(pictureUrl, size);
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

const elementOf = ({ press, chosen = false, title, label = title, attributes }: UiCardOptions): UiElement => {
  if (!press) return { tag: "article", label, attributes };
  return { tag: "button", press, attributes: { "aria-pressed": String(chosen), ...attributes } };
};
