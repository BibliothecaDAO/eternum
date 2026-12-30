import { writeFileSync } from "node:fs";
import { BiomeTypeToId } from "@bibliothecadao/types/terrain";
import { surfaceKindOn, surfaceLandAt } from "../../../../packages/core/src/utils/biome/surface-land";
import { nativeSurfaceLand } from "../schema/balance.gen";

const SPACING = 200_000;
const DAYS = 48;
const PLACES_A_DAY = 8;
const SURFACE_STEPS = 15;

const places = Array.from({ length: DAYS }, (_, mapDay) => {
  const number = nativeSurfaceLand.numbers.first_day + mapDay;
  const region = mapDay % 7;
  const centre = { col: region * SPACING + SPACING / 2, row: mapDay * 4 * SPACING + SPACING / 2 };
  const seeds = { elevation_seed: number, moisture_seed: number };
  const tiles = Array.from({ length: PLACES_A_DAY }, (_, index) => {
    const at = (step: number) => ((mapDay * 5 + index * step) % (2 * SURFACE_STEPS + 1)) - SURFACE_STEPS;
    const place = { col: centre.col + at(11), row: centre.row + at(7) };
    return [place.col, place.row, BiomeTypeToId[surfaceLandAt(place, { number, centre }, seeds).biome]];
  });
  return [number, surfaceKindOn(number), ...tiles.flat()];
});

writeFileSync(
  new URL("../tests/fixtures/surface-land.txt", import.meta.url),
  [DAYS, PLACES_A_DAY, ...places.flat()].join("\n") + "\n",
);
