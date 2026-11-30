import { writeFileSync } from "node:fs";
import { hash } from "starknet";

// Source kind, target kind, source troops, target troops, amount, source ends, slot receives the loadout.
const cases = [
  [0, 1, 600, 0, 600, 1, 1],
  [0, 1, 600, 0, 1, 0, 0],
  [0, 1, 600, 400, 1, 0, 0],
  [0, 1, 600, 400, 600, 1, 0],
  [1, 0, 600, 400, 1, 0, 0],
  [1, 0, 600, 400, 600, 1, 0],
  [0, 0, 600, 400, 1, 0, 0],
  [0, 0, 600, 400, 600, 1, 0],
];
const bareArmyIntoEmptySlot = hash.computePoseidonHashOnElements(Array(16).fill(0));
writeFileSync(
  new URL("./troop-transfer.txt", import.meta.url),
  [cases.length, ...cases.flat(), bareArmyIntoEmptySlot, ""].join("\n"),
);
