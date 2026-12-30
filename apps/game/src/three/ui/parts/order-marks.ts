import { HUD_COLORS } from "@/tokens";
import { courtMark } from "./court";
import { drawnUrl } from "./drawn";

const paths = {
  move: "M3 19 16 6 29 19 29 27 16 16 3 27Z",
  explore: "M1 16Q16 -6 31 16Q16 38 1 16ZM8 16Q16 4 24 16Q16 28 8 16ZM13 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0Z",
};

export const orderIcon = (kind: keyof typeof paths) => courtMark(paths[kind], HUD_COLORS.ink);

const cell = 80;
const fill = 0;
const move = 1;
const explore = 2;
const columns = 3;
const pad = (cell - 32) / 2;
const mark = (kind: keyof typeof paths, index: number) =>
  `<path transform="translate(${cell * index + pad} ${pad})" stroke="black" stroke-width="4" stroke-linejoin="round" paint-order="stroke" fill="white" fill-rule="evenodd" d="${paths[kind]}"/>`;

export const orderAtlas = {
  fill,
  move,
  explore,
  columns,
  url: drawnUrl(
    columns * cell,
    cell,
    `<rect width="${cell}" height="${cell}" fill="white" opacity=".08"/>${mark("move", move)}${mark("explore", explore)}`,
  ),
};
