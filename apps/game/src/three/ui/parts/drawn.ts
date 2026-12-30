import type { UiColor } from "../ui-node";

const SHARPNESS = 4;

export const cssOf = ([red, green, blue, alpha]: UiColor): string =>
  `rgb(${[red, green, blue].map((channel) => Math.round(channel * 255)).join(" ")} / ${alpha})`;

export const drawnUrl = (width: number, height: number, inside: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width * SHARPNESS}' height='${height * SHARPNESS}' viewBox='0 0 ${width} ${height}'>${inside}</svg>`,
  )}`;
