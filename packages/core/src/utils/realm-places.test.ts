import { expect, it } from "vitest";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { BUILDINGS_CENTER, getNeighborHexes } from "@bibliothecadao/types";
import { collectionGain, petsToHouse, type PlaceRules, type RealmBoard, waitingPets } from "./realm-places";

const pet = (id: bigint, col = 0) => ({ id, kind: 1, strengthBps: 200, looks: 0n, col, row: col });
const board = (pets: RealmBoard["pets"]): RealmBoard => ({ level: 1, plots: [], pets });

it("breaks ties between waiting pets in the order they were freed", () => {
  expect(waitingPets(board([pet(1n, 11), pet(4n), pet(3n), pet(2n)])).map((p) => p.id)).toEqual([2n, 3n, 4n]);
  expect(waitingPets(board([pet(1n, 11)]))).toEqual([]);
});

const PASTURE = 53;
const FARM = 37;
const { nature_rules, place_rules, pet_rules } = release.definition.structures;
const rules: PlaceRules = {
  rooms: place_rules.Some.rooms,
  gains: nature_rules.Some.gains,
  petBps: pet_rules.Some.kind_strengths_bps,
};
const FIRST = { col: 11, row: 13, category: PASTURE };
const SECOND = { col: 12, row: 13, category: PASTURE };
const FIELD = { col: 9, row: 9, category: FARM };
const housedIn = ({ col, row }: typeof FIRST, ids: readonly bigint[]) => ids.map((id) => ({ ...pet(id), col, row }));
const roomsFrom = (place: typeof FIRST, pets: RealmBoard["pets"]) =>
  petsToHouse(rules, { ...board(pets), plots: [FIELD, FIRST, SECOND] }, place).map(({ id, pasture }) => [
    id,
    pasture?.col ?? null,
  ]);

it("fills only free rooms in the chosen Pasture", () => {
  const pets = [...housedIn(FIRST, [1n, 2n, 3n]), pet(4n), pet(5n), pet(6n)];
  expect(roomsFrom(FIRST, pets)).toEqual([[4n, FIRST.col]]);
  expect(roomsFrom(SECOND, pets)).toEqual([
    [4n, SECOND.col],
    [5n, SECOND.col],
    [6n, SECOND.col],
  ]);
});

it("leaves housed pets in place and houses none outside a Pasture", () => {
  const full = [...housedIn(FIRST, [1n, 2n, 3n, 4n]), ...housedIn(SECOND, [5n, 6n, 7n, 8n])];
  expect(roomsFrom(FIRST, [...full, pet(9n)])).toEqual([]);
  expect(roomsFrom(FIELD, [pet(9n)])).toEqual([]);
});

it("counts only housed pets in the first four Pastures in castle ring order", () => {
  const plots = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1])
    .slice(0, 5)
    .map((plot) => ({ ...plot, category: PASTURE }))
    .reverse();
  const pets = [...housedIn(plots[0]!, [1n, 2n]), ...housedIn(plots[1]!, [3n]), pet(4n)];
  expect(collectionGain({ level: 3, plots, pets })).toBe(200);
  expect(petsToHouse(rules, { level: 3, plots, pets }, plots[0]!)).toEqual([]);
  expect(collectionGain({ level: 3, plots: plots.slice(0, 4), pets })).toBe(600);
  const full = plots.flatMap((plot, i) =>
    housedIn(
      plot,
      [1n, 2n, 3n, 4n].map((id) => id + BigInt(i * 4)),
    ),
  );
  expect([0, 1, 2, 3, 4].map((level) => collectionGain({ level, plots, pets: full }))).toEqual([
    800, 1600, 2400, 3200, 3200,
  ]);
});

it("sums the saved strengths of three pets in the same Pasture", () => {
  const pets = housedIn(FIRST, [1n, 2n, 3n]).map((pet, i) => ({ ...pet, strengthBps: (i + 1) * 100 }));
  expect(collectionGain({ ...board(pets), plots: [FIRST] })).toBe(600);
});

it("fills vacancies before replacing only strictly weaker residents", () => {
  const pets = [
    ...housedIn(FIRST, [1n, 2n]),
    { ...housedIn(FIRST, [3n])[0]!, strengthBps: 100 },
    pet(4n),
    pet(5n),
    { ...pet(6n), strengthBps: 300 },
  ];
  expect(roomsFrom(FIRST, pets)).toEqual([
    [6n, FIRST.col],
    [3n, null],
    [4n, FIRST.col],
  ]);
});

it("upgrades all sixteen occupied rooms through both higher tiers", () => {
  const plots = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1])
    .slice(0, 4)
    .map(({ col, row }) => ({ col, row, category: PASTURE }));
  const pets = plots.flatMap((plot, index) =>
    housedIn(
      plot,
      [1n, 2n, 3n, 4n].map((id) => id + BigInt(index * 4)),
    ).map((resident) => ({ ...resident, strengthBps: 100 })),
  );
  const realm = { level: 3, plots, pets };
  expect(collectionGain(realm)).toBe(1600);
  for (const strengthBps of [200, 300]) {
    const arrivals = pets.slice(0, 16).map(({ id }) => ({ ...pet(id + BigInt(pets.length)), strengthBps }));
    pets.push(...arrivals);
    for (const plot of plots) {
      const moves = petsToHouse(rules, realm, plot);
      expect(moves).toHaveLength(8);
      for (const { id, pasture } of moves) Object.assign(pets.find((p) => p.id === id)!, pasture ?? { col: 0, row: 0 });
      expect(petsToHouse(rules, realm, plot)).toEqual([]);
    }
    expect(collectionGain(realm)).toBe(16 * strengthBps);
    expect(waitingPets(realm)).toHaveLength(pets.length - 16);
  }
});
