import { writeFileSync } from "node:fs";
import { BuildingType, getProducedResource } from "@bibliothecadao/types";
import { nativeResearchConstants as research } from "../schema/balance.gen";
import { seasonOneReleaseDefinition } from "../../../../config/deployer/clean/config/native-preset";

const { structures, resources } = seasonOneReleaseDefinition();
const board = structures.board.unwrap() as { workshop_rate: bigint; output_step_bps: number };
const gains = structures.nature_rules.unwrap()!.gains;
const baseRate = (building: BuildingType): bigint =>
  building === BuildingType.ResourceLabor
    ? board.workshop_rate
    : resources.resources.find(({ resource_type }) => resource_type === getProducedResource(building))!.realm_rate;
const share = (rate: bigint, bps: number): bigint => (rate * BigInt(bps)) / 10_000n;

const cases = gains.flatMap(({ building, place, gain_bps }) => {
  const base = baseRate(building);
  return [0, 3].flatMap((level) =>
    [0, 200, 3200].flatMap((housed) =>
      [0, 1, 2, 6].flatMap((count) =>
        [0, 1, 3].map((architecture) => {
          const step = architecture * research.ARCHITECTURE_STEP_BPS;
          const rate =
            base +
            share(base, level * board.output_step_bps) +
            share(base, housed) +
            share(base, count * (gain_bps + step));
          return [building, place, level, housed, count, step, rate];
        }),
      ),
    ),
  );
});

writeFileSync(
  new URL("../tests/fixtures/building-output.txt", import.meta.url),
  [cases.length, ...cases.flat()].join("\n") + "\n",
);
