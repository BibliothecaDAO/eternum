import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { image, row, text, type UiBox, type UiNode, type UiPaint } from "../ui-node";
import { letterSizeOf, textWidth } from "../ui-type";

type BadgeInside = { word: string; iconUrl?: string } | { word?: undefined; iconUrl: string };

export type BadgeOptions = BadgeInside & {
  label?: string;
  tint?: UiTint;
  face?: "filled" | "outlined";
  size?: "regular" | "large";
  isNews?: boolean;
};

const SIZES = {
  regular: { height: 16, sidePad: 4, iconSize: 12 },
  large: { height: 24, sidePad: 8, iconSize: 16 },
} as const;
const TILE = {
  regular: { height: 20, sidePad: 6, letters: 13 },
  large: { height: 28, sidePad: 9, letters: 17 },
} as const;
const GAP = 3;
const RIM_WIDTH = 1.5;
const OVER_THE_WORD = 2;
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

    const countTile = (figure: string): UiBox => {
      const tile = TILE[size];
      const letters = letterSizeOf({ ...type.badge, size: tile.letters });
      const height = Math.round((tile.height * letters) / tile.letters);
      const style = { ...type.badge, size: letters, line: letters + 3 };
      const width = Math.max(height, Math.ceil(textWidth(figure, style)) + 2 * tile.sidePad);
      const paint = isNews ? look.surface.news.rest : { ...ground, radius: height / 2 };
      return tileWith(text(figure, style, isNews ? tone.dark : count.ink, { lines: 1 }), width, height, paint);
    };

    const pictureTile = (url: string): UiBox => {
      const { height, iconSize } = SIZES[size];
      return tileWith(image(url, iconSize), height, height, look.surface.light.rest);
    };

    if (counts && word !== undefined) return countTile(word);
    if (!filled && word === undefined && iconUrl !== undefined) return pictureTile(iconUrl);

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

export const wordBadgeOf = (look: UiLook) => {
  const badge = badgeOf(look);
  return (options: BadgeOptions, wordWidth: number): UiBox => {
    const mark = badge(options);
    const { width = 0, height = 0 } = mark;
    return {
      ...mark,
      untouched: true,
      offset: [(wordWidth + width) / 2 - OVER_THE_WORD, look.mode !== null ? 0 : -height / 2],
    };
  };
};
