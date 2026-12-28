import { expect, it } from "vitest";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { afterMoves, freeRoom, petsToHouse, type PlaceRules, type RealmBoard, waitingPet } from "./realm-places";

const pet = (id: bigint, strengthBps: number, col = 0) => ({ id, kind: 1, looks: 0n, strengthBps, col, row: col });
const board = (pets: RealmBoard["pets"]): RealmBoard => ({ radius: 3, plots: [], pets, fish: [] });

it("calls the strongest pet without a home first, and of two as strong the one freed first", () => {
  expect(waitingPet(board([pet(1n, 900, 11), pet(4n, 700), pet(3n, 700), pet(2n, 500)]))?.id).toBe(3n);
  expect(waitingPet(board([pet(1n, 900, 11)]))).toBeUndefined();
});

const PASTURE = 53;
const FARM = 37;
const { nature_rules, place_rules, pet_rules, fish_rules } = release.definition.structures;
const rules: PlaceRules = {
  ...place_rules.Some,
  gains: nature_rules.Some.gains,
  pets: pet_rules.Some,
  fishStrengths: fish_rules.Some.strengths_bps,
};
const FIRST = { col: 11, row: 13, category: PASTURE };
const SECOND = { col: 12, row: 13, category: PASTURE };
const FIELD = { col: 9, row: 9, category: FARM };
const housedIn = ({ col, row }: typeof FIRST, ids: readonly bigint[]) =>
  ids.map((id) => ({ ...pet(id, 500), col, row }));
const roomsFrom = (place: typeof FIRST, pets: RealmBoard["pets"]) =>
  petsToHouse(rules, { ...board(pets), plots: [FIELD, FIRST, SECOND] }, place).map(({ id, pasture }) => [
    id,
    pasture.col,
  ]);

it("sends the strongest pets that wait to the free rooms of the joined Pastures", () => {
  const pets = [...housedIn(FIRST, [1n, 2n, 3n]), pet(4n, 500), pet(5n, 900), pet(6n, 700)];
  expect(roomsFrom(FIRST, pets)).toEqual([
    [5n, FIRST.col],
    [6n, SECOND.col],
    [4n, SECOND.col],
  ]);
});

it("leaves the housed pets where they are however strong the ones that wait, and houses none outside a Pasture", () => {
  const full = [...housedIn(FIRST, [1n, 2n, 3n, 4n]), ...housedIn(SECOND, [5n, 6n, 7n, 8n])];
  expect(roomsFrom(FIRST, [...full, pet(9n, 900)])).toEqual([]);
  expect(roomsFrom(FIELD, [pet(9n, 900)])).toEqual([]);
});

it("finds the first room free in any Pasture, counting a pet on its way as already there", () => {
  const plots = [FIELD, FIRST, SECOND];
  const three = { ...board([...housedIn(FIRST, [1n, 2n, 3n]), pet(9n, 900)]), plots };
  const first = { col: FIRST.col, row: FIRST.row };
  const second = { col: SECOND.col, row: SECOND.row };
  expect(freeRoom(rules, three)).toEqual(first);
  const coming = afterMoves(three, [{ id: 9n, pasture: first }]);
  expect(freeRoom(rules, coming)).toEqual(second);
  expect(freeRoom(rules, { ...coming, plots: [FIELD, FIRST] })).toBeUndefined();
  expect(freeRoom(rules, { ...three, plots: [FIELD] })).toBeUndefined();
});
