import { writeFileSync } from "node:fs";
import { petKindOf, siteBeastOf, VEIL_BOSSES } from "@bibliothecadao/types";
import { VEIL_BOSS_KINDS } from "../../../../packages/core/src/utils/veil-boss";
import { nativeRingConstants } from "../schema/balance.gen";

const SURFACE = 0;
const families = ["herd", "band", "camp", "rift"] as const;
const rings = Array.from({ length: nativeRingConstants.DARK }, (_, index) => index + 1);

const surface = families.flatMap((family) =>
  rings.map((ring) => petKindOf(siteBeastOf(family, SURFACE, { gameHasDeep: true, ring }))),
);
const bosses = VEIL_BOSS_KINDS.map((boss) => petKindOf(VEIL_BOSSES[boss]));

writeFileSync(
  new URL("../tests/fixtures/pet-kinds.txt", import.meta.url),
  [surface.length, ...surface, bosses.length, ...bosses].join("\n") + "\n",
);
