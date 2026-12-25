import {
  type Stops,
  TILE_LINES,
  TILE_SHADOW,
  tileCut,
  tileInsets,
  tileMargin,
  tileOutline,
  tileRimLayers,
  tileSlice,
  VIOLET,
} from "@/three/ui/ui-tile-pen";
import { MIST_COLORS } from "@/tokens";

const HEIGHT = 52;
const WELL = { face: "well" } as const;
const PICTURE = { width: 160, height: HEIGHT };

const rounded = (value: number): number => Math.round(value * 100) / 100;
const px = (value: number): string => `${rounded(value)}px`;

export const gradient = (stops: readonly string[]): string => `linear-gradient(${stops.join(", ")})`;
const gradientOf = (stops: Stops): string =>
  gradient(stops.map(([at, colour]) => (at % 1 === 0 ? colour : `${colour} ${at * 100}%`)));

const rimFill = (fill: string | Stops, id: string): { fill: string; paint: string } =>
  typeof fill === "string"
    ? { fill, paint: "" }
    : {
        fill: `url(#${id})`,
        paint: `<linearGradient id='${id}' x2='0' y2='1'>${fill
          .map(([at, colour]) => `<stop offset='${at}' stop-color='${colour}'/>`)
          .join("")}</linearGradient>`,
      };

const rimPicture = (): string => {
  const margin = tileMargin(WELL);
  const [width, height] = [PICTURE.width + margin * 2, PICTURE.height + margin * 2];
  const layers = tileRimLayers(PICTURE).map(([inset, colours], at) => {
    const { fill, paint } = rimFill(colours, `r${at}`);
    const points = tileOutline(PICTURE, inset).map(([x, y]) => `${rounded(x + margin)},${rounded(y + margin)}`);
    return `${paint}<polygon points='${points.join(" ")}' fill='${fill}'/>`;
  });
  const shade = `drop-shadow(0 ${TILE_SHADOW.down}px ${TILE_SHADOW.blur / 2}px ${TILE_SHADOW.color})`;
  const picture = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><g style='filter:${shade}'>${layers.join("")}</g></svg>`;
  return `url("data:image/svg+xml,${picture.replaceAll("%", "%25").replaceAll("#", "%23")}")`;
};

export const loadingBar = (): Record<string, string> => {
  const { face, line } = tileInsets(PICTURE);
  return {
    "mist-ground": MIST_COLORS.ground,
    "mist-sky": gradient(MIST_COLORS.sky),
    "bar-height": px(HEIGHT),
    "bar-margin": px(tileMargin(WELL)),
    "bar-slice": String(Math.round(tileSlice(WELL, HEIGHT))),
    "bar-rim": rimPicture(),
    "bar-face": px(face),
    "bar-face-cut": px(tileCut(PICTURE, face)),
    "bar-line-in": px(line - face),
    "bar-line-cut": px(tileCut(PICTURE, line)),
    "bar-well": gradient(MIST_COLORS.well),
    "bar-fill": gradientOf(VIOLET),
    "bar-line": TILE_LINES.lit,
  };
};
