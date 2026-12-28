import { type Stops, EDGE, STONE, TILE_SHADOW, tileCut, tileRim } from "./ui-tile-pen";
import { MIST_COLORS } from "@/tokens";

export const LOADING_SCREEN = {
  clearOfMark: 150,
  leastSide: 10,
  phone: { mark: 168, bar: 370, foot: 24 },
  computer: { mark: 240, bar: 620, foot: 30 },
} as const;
export const LOADING_BAR = {
  height: 82,
  inset: 20,
  track: 9,
  foot: 22,
  letters: 17,
  well: "#171225",
  start: "#7542cb",
  end: "#ffd178",
} as const;
const PICTURE = { width: 160, height: LOADING_BAR.height };

const rounded = (value: number): number => Math.round(value * 100) / 100;
const px = (value: number): string => `${rounded(value)}px`;

const gradient = (stops: readonly string[]): string => `linear-gradient(${stops.join(", ")})`;
const gradientOf = (stops: Stops): string =>
  gradient(stops.map(([at, colour]) => (at % 1 === 0 ? colour : `${colour} ${rounded(at * 100)}%`)));

const screenSizes = (device: string, { mark, bar, foot }: Record<"mark" | "bar" | "foot", number>) => ({
  [`${device}-mark`]: px(mark),
  [`${device}-bar`]: px(bar),
  [`${device}-foot`]: px(foot),
});

export const loadingBar = (): Record<string, string> => {
  const face = tileRim(PICTURE, "well");
  const { height, inset, track, foot, letters, well, start, end } = LOADING_BAR;
  return {
    "mist-sky": gradient(MIST_COLORS.sky),
    "clear-of-mark": px(LOADING_SCREEN.clearOfMark),
    "least-side": px(LOADING_SCREEN.leastSide),
    ...screenSizes("phone", LOADING_SCREEN.phone),
    ...screenSizes("computer", LOADING_SCREEN.computer),
    "bar-height": px(height),
    "bar-shade": `drop-shadow(${["0", px(TILE_SHADOW.down), px(TILE_SHADOW.blur / 2), TILE_SHADOW.color].join(" ")})`,
    "bar-cut": px(tileCut(PICTURE, 0)),
    "bar-edge": gradientOf(EDGE),
    "bar-face": px(face),
    "bar-face-cut": px(tileCut(PICTURE, face)),
    "bar-stone": gradientOf(STONE),
    "bar-letters": px(letters),
    "bar-inset": px(inset - face),
    "bar-foot": px(foot - face),
    "bar-track": px(track),
    "bar-well": well,
    "bar-fill": gradient([start, end]),
  };
};
