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

// Relics are ordered Blade, Ward, Stamina, Antidote. Each has carried rank, active rank and expiry.
const now = 1200;
const armyOaths = 12;
const armyRelics = [
  [0, 4, 4800],
  [2, 3, 2400],
  [1, 2, now],
  [0, 5, 7200],
];
const guardOaths = 4;
const guardRelics = [
  [2, 3000],
  [1, 4600],
  [3, 5900],
];
const sourceTraining = [2, 4];
const targetTraining = [3, 2];
const active = (rank, expiry) => (rank && expiry > now ? [rank, expiry] : [0, 0]);
const relicWords = armyRelics.map(([carried, rank, expiry]) => [carried, ...active(rank, expiry)]);
const servedPlunder = [0, 0, 0];
const army = [armyOaths, ...relicWords.slice(0, 2).flat(), ...servedPlunder, ...relicWords.slice(2).flat()];
const guard = [guardOaths, ...guardRelics.flatMap(([rank, expiry]) => active(rank, expiry))];

// Kind 0 is a field army, kind 1 is a Deep slot. All rows move the whole source.
const commitments = [
  [0, 1, 600, 0, 0, army],
  [0, 1, 600, 400, 1, [...army, ...guard]],
  [1, 0, 400, 600, 1, guard],
  [0, 0, 600, 400, 0, [...army, ...sourceTraining, ...targetTraining]],
  [0, 1, 600, 1, 0, [...army, 0, 0, 0, 0, 0, 0, 0]],
];
writeFileSync(
  new URL("./troop-transfer-commitments.txt", import.meta.url),
  [
    now,
    armyOaths,
    ...armyRelics.flat(),
    guardOaths,
    ...guardRelics.flat(),
    ...sourceTraining,
    ...targetTraining,
    ...commitments.flatMap(([from, to, source, target, loaded, words]) => [
      from,
      to,
      source,
      target,
      loaded,
      hash.computePoseidonHashOnElements(words),
    ]),
    "",
  ].join("\n"),
);
