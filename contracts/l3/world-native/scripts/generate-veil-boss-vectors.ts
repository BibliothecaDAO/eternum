import { writeFileSync } from "node:fs";
import { VEIL_BOSS_KINDS, veilBossOfDay } from "../../../../packages/core/src/utils/veil-boss";

const REALMS: readonly (readonly [seed: bigint, regionId: number])[] = [
  [93n, 1],
  [93n, 2],
  [0x5eedn, 1],
  [2n ** 250n, 8000],
];
const DAYS = 12;

const vectors = REALMS.flatMap(([seed, regionId]) => [
  seed,
  regionId,
  ...Array.from({ length: DAYS }, (_, day) => VEIL_BOSS_KINDS.indexOf(veilBossOfDay(seed, regionId, day))),
]);

writeFileSync(new URL("../tests/fixtures/veil-boss-kinds.txt", import.meta.url), vectors.join("\n") + "\n");
