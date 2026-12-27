import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode, type UiPaint } from "../ui-node";
import { textWidth } from "../ui-type";

export interface BadgeOptions {
  word?: string;
  iconUrl?: string;
  label?: string;
  tint?: UiTint;
  face?: "filled" | "outlined" | "news";
  size?: "regular" | "large";
  isNews?: boolean;
}

const SIZES = {
  regular: { height: 16, sidePad: 4, iconSize: 12 },
  large: { height: 24, sidePad: 8, iconSize: 16 },
} as const;
const TILE = {
  regular: { height: 20, sidePad: 6, letters: 13 },
  large: { height: 28, sidePad: 9, letters: 17 },
} as const;
const DOT = 10;
const GAP = 3;
const RIM_WIDTH = 1.5;
const PAST_THE_SIDE = { alone: 3, joined: -3 } as const;

export const badgeOf =
  (look: UiLook) =>
  ({ word, iconUrl, label, tint, face = "filled", size = "regular", isNews = false }: BadgeOptions): UiBox => {
    const { tone, type } = look;
    const { count } = look;
    const color = tintOf(look, tint ?? "gold");
    const filled = face === "filled";
    const counts = tint === undefined;
    const ground = counts
      ? { fill: count.fill, fillTo: count.fillTo, border: count.rim, borderWidth: RIM_WIDTH }
      : { fill: color, border: color, borderWidth: 1 };
    const said = {
      silent: label === undefined,
      element: label === undefined ? undefined : ({ tag: "span", label, attributes: { role: "img" } } as const),
    };

    const tileWith = (inside: UiNode, width: number, height: number, paint: UiPaint): UiBox =>
      row([inside], { width, height, align: "center", justify: "center", paint, ...said });

    const countTile = (figure: string, paint: UiPaint): UiBox => {
      const { height, sidePad, letters } = TILE[size];
      const style = { ...type.badge, size: letters, line: letters + 3 };
      const width = Math.max(height, Math.ceil(textWidth(figure, style)) + 2 * sidePad);
      return tileWith(text(figure, style, tone.ink, { lines: 1 }), width, height, paint);
    };

    const pictureTile = (url: string): UiBox => {
      const { height, iconSize } = SIZES[size];
      return tileWith(image(url, iconSize), height, height, look.surface.light.rest);
    };

    if (word === undefined && iconUrl === undefined)
      return column([], {
        width: DOT,
        height: DOT,
        paint: { ...ground, radius: DOT / 2 },
        ...said,
      });

    if (face === "news" && word !== undefined) {
      const style = { ...type.strong, size: 15, line: 18 };
      const diameter = 22;
      return tileWith(
        text(word, style, [1, 1, 0.95, 1]),
        Math.max(diameter, Math.ceil(textWidth(word, style)) + 8),
        diameter,
        { fill: [0.76, 0.05, 0.06, 1], border: [1, 0.8, 0.55, 1], borderWidth: RIM_WIDTH, radius: diameter / 2 },
      );
    }
    const tile = look.surface[isNews ? "news" : "mark"];
    if (counts && tile && word !== undefined) return countTile(word, tile.rest);
    if (tile && !filled && word === undefined && iconUrl !== undefined) return pictureTile(iconUrl);

    const { height, sidePad, iconSize } = SIZES[size];
    const style = size === "large" ? type.labelStrong : type.badge;
    const inside: UiNode[] = [
      ...(iconUrl === undefined ? [] : [image(iconUrl, iconSize)]),
      ...(word === undefined ? [] : [text(word, style, filled ? (counts ? count.ink : tone.dark) : color)]),
    ];

    const content =
      (iconUrl === undefined ? 0 : iconSize) +
      (word === undefined ? 0 : textWidth(word, style)) +
      (inside.length > 1 ? GAP : 0);
    return row(inside, {
      width: word === undefined ? height : Math.max(height, Math.ceil(content + 2 * sidePad)),
      height,
      gap: GAP,
      align: "center",
      justify: "center",
      paint: { ...(filled ? ground : { fill: tone.raised, border: color, borderWidth: 1 }), radius: height / 2 },
      ...said,
    });
  };

export const cornerBadgeOf = (look: UiLook) => {
  const badge = badgeOf(look);
  return (
    options: BadgeOptions,
    { right, top = 0, stands = "alone" }: { right: number | "end"; top?: number; stands?: keyof typeof PAST_THE_SIDE },
  ): UiBox => {
    const mark = badge(options);
    const { width = 0, height = 0 } = mark;
    const left = right === "end" ? 0 : right - width;
    return { ...mark, untouched: true, offset: [left + PAST_THE_SIDE[stands], top - height / 2] };
  };
};
