const SHARPNESS = 4;

export const drawnUrl = (width: number, height: number, inside: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * SHARPNESS}" height="${height * SHARPNESS}" viewBox="0 0 ${width} ${height}">${inside}</svg>`,
  )}`;

export const markUrl = (path: string, fill: string) =>
  drawnUrl(32, 32, `<path fill="${fill}" fill-rule="evenodd" d="${path}"/>`);
