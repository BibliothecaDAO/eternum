import { type Stops, VIOLET_LINE, TILE_SHADOW, tileCut, tileInsets, tileRimLayers, VIOLET } from "./ui-tile-pen";
import { MIST_COLORS } from "@/tokens";

const HEIGHT = 52;
const PICTURE = { width: 160, height: HEIGHT };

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

export const loadingBar = (): Record<string, string> => {
  const { face, line } = tileInsets(PICTURE);
  return {
    "mist-sky": gradient(MIST_COLORS.sky),
    "bar-height": px(HEIGHT),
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
