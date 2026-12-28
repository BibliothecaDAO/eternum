import { expect, it } from "vitest";
import { type RealmBoard, waitingPet } from "./realm-places";

const pet = (id: bigint, strengthBps: number, col = 0) => ({ id, kind: 1, looks: 0n, strengthBps, col, row: col });
const board = (pets: RealmBoard["pets"]): RealmBoard => ({ radius: 3, plots: [], pets, fish: [] });

it("calls the strongest pet without a home first, and of two as strong the one freed first", () => {
  expect(waitingPet(board([pet(1n, 900, 11), pet(4n, 700), pet(3n, 700), pet(2n, 500)]))?.id).toBe(3n);
  expect(waitingPet(board([pet(1n, 900, 11)]))).toBeUndefined();
});
