import { writeFileSync } from "node:fs";
import { BuildingType, getProducedResource } from "@bibliothecadao/types";
import { seasonOneReleaseDefinition } from "../../../../config/deployer/clean/config/native-preset";

const { structures, resources } = seasonOneReleaseDefinition();
const board = structures.board.unwrap() as { workshop_rate: bigint; output_step_bps: number };
const gains = structures.nature_rules.unwrap()!.gains;
const kinds = [...new Set(gains.map(({ place }) => place))];
const producers = [...new Set(gains.map(({ building }) => building))];
const surroundings = [[], ...kinds.map((kind) => [kind]), [BuildingType.Orchard, BuildingType.Pond], kinds];
const levels = [0, 3, 12];

const baseRate = (building: BuildingType): bigint =>
  building === BuildingType.ResourceLabor
    ? board.workshop_rate
    : resources.resources.find(({ resource_type }) => resource_type === getProducedResource(building))!.realm_rate;
const share = (rate: bigint, bps: number): bigint => (rate * BigInt(bps)) / 10_000n;
const gainOf = (place: number, building: number): number =>
  gains.find((gain) => gain.place === place && gain.building === building)?.gain_bps ?? 0;
const output = (building: BuildingType, level: number, places: number[]): bigint => {
  const base = baseRate(building);
  return places.reduce(
    (rate, place) => rate + share(base, gainOf(place, building)),
    base + share(base, level * board.output_step_bps),
  );
};

const cases = producers.flatMap((building) =>
  levels.flatMap((level) =>
    surroundings.map((places) => [building, level, places.length, ...places, output(building, level, places)]),
  ),
);
writeFileSync(
  new URL("../tests/fixtures/building-output.txt", import.meta.url),
  [cases.length, ...cases.flat()].join("\n") + "\n",
);
