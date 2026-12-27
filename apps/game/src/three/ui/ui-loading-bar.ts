import { type Stops, VIOLET_LINE, TILE_SHADOW, tileCut, tileInsets, tileRimLayers, VIOLET } from "./ui-tile-pen";
import { MIST_COLORS } from "@/tokens";

export const LOADING_SCREEN = {
  clearOfMark: 150,
  leastSide: 16,
  phone: { mark: 168, bar: 342, foot: 46 },
  computer: { mark: 240, bar: 560, foot: 40 },
} as const;
export const LOADING_BAR_HEIGHT = 52;
const PICTURE = { width: 160, height: LOADING_BAR_HEIGHT };

const rounded = (value: number): number => Math.round(value * 100) / 100;
const px = (value: number): string => `${rounded(value)}px`;

const gradient = (stops: readonly string[]): string => `linear-gradient(${stops.join(", ")})`;
const gradientOf = (stops: Stops): string =>
  gradient(stops.map(([at, colour]) => (at % 1 === 0 ? colour : `${colour} ${rounded(at * 100)}%`)));

const rimRings = (): Record<string, string> =>
  Object.fromEntries(
    tileRimLayers(PICTURE).flatMap(([inset, fill], at) => [
      [`bar-ring-${at}`, px(inset)],
      [`bar-ring-${at}-cut`, px(tileCut(PICTURE, inset))],
      [`bar-ring-${at}-paint`, typeof fill === "string" ? fill : gradientOf(fill)],
    ]),
  );

const screenSizes = (device: string, { mark, bar, foot }: Record<"mark" | "bar" | "foot", number>) => ({
  [`${device}-mark`]: px(mark),
  [`${device}-bar`]: px(bar),
  [`${device}-foot`]: px(foot),
});

export const loadingBar = (): Record<string, string> => {
  const { face, line } = tileInsets(PICTURE);
  return {
    "mist-sky": gradient(MIST_COLORS.sky),
    "clear-of-mark": px(LOADING_SCREEN.clearOfMark),
    "least-side": px(LOADING_SCREEN.leastSide),
    ...screenSizes("phone", LOADING_SCREEN.phone),
    ...screenSizes("computer", LOADING_SCREEN.computer),
    "bar-height": px(LOADING_BAR_HEIGHT),
    "bar-shade": `drop-shadow(${["0", px(TILE_SHADOW.down), px(TILE_SHADOW.blur / 2), TILE_SHADOW.color].join(" ")})`,
    ...rimRings(),
    "bar-face": px(face),
    "bar-face-cut": px(tileCut(PICTURE, face)),
    "bar-line-in": px(line - face),
    "bar-line-cut": px(tileCut(PICTURE, line)),
    "bar-well": gradient(MIST_COLORS.well),
    "bar-fill": gradientOf(VIOLET),
    "bar-line": VIOLET_LINE,
  };
};
