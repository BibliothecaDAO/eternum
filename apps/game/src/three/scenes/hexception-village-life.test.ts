import { PerspectiveCamera, Vector3 } from "three";
import { BuildingType } from "@bibliothecadao/types";
import { TileManager } from "@bibliothecadao/eternum";
import { afterEach, beforeEach, expect, it } from "vitest";

import { realmBoard } from "@/ui/features/frontier/build/build-fixture";
import type { VillageLife } from "../terrain/village-lanes";

const { default: HexceptionScene } = await import("./hexception");

const REALM = 7;
const FRAME = 1 / 60;
const PASTURE = { col: 11, row: 10 };
const CASTLE_DOOR = { col: 0, row: 0 };
const OTHER_REALM = 8;

const pet = (id: number, at: { col: number; row: number }, home = REALM) => ({
  model: "Pet",
  key: `0x2${id}`,
  value: {
    game_id: 1,
    pet_id: String(id),
    home_id: String(home),
    kind: 1,
    looks: "0",
    born_at: "0",
    first_parent: "0",
    second_parent: "0",
    inner_col: at.col,
    inner_row: at.row,
    strength_bps: 500,
  },
});

beforeEach(() => window.history.replaceState(null, "", "/g/0x1/1/hex?col=5&row=5"));
afterEach(() => window.history.replaceState(null, "", "/"));

const realmWithAPasture = () => {
  const { store } = realmBoard();
  store.applyFacts([
    {
      model: "Building",
      key: "0xb11",
      value: {
        game_id: 1,
        structure_id: String(REALM),
        inner_col: PASTURE.col,
        inner_row: PASTURE.row,
        category: BuildingType.Pasture,
        paused: false,
        labor_paid: "0",
      },
    },
    pet(1, CASTLE_DOOR),
    pet(2, CASTLE_DOOR),
  ] as never);
  const tiles = TileManager.forStructure(store, {} as never, REALM);
  const drawn: VillageLife[] = [];
  let reads = 0;
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    camera: new PerspectiveCamera(),
    controls: { target: new Vector3(0, 0, 14) },
    game: { store },
    shownRealmId: REALM,
    shownRealmBuildingsScoped: true,
    sinceVillageRead: 0,
    highlights: [],
    buildings: tiles.existingBuildings(),
    village: { realmId: REALM, boardRadius: 4 },
    pokes: { step: () => {} },
    walkers: { step: () => {}, update: (_village: unknown, life: VillageLife) => drawn.push(life) },
    tileManager: tiles,
    redrawStaleGrid: () => {},
  });
  const read = scene.readShownVillageLife.bind(scene);
  scene.readShownVillageLife = () => {
    reads += 1;
    return read();
  };
  scene.peopleVillage();
  reads = 0;
  const stop = store.subscribe((changes) => scene.answerFactChanges(changes));
  const housed = () => drawn.at(-1)!.plots.flatMap(({ pets }) => pets.map(({ id }) => id));
  return { scene, store, housed, frame: () => scene.stepVillage(FRAME), readsSoFar: () => reads, stop };
};

it("draws the pets the game housed on the next frame, and reads the Realm once for all of them", () => {
  const { store, housed, frame, readsSoFar, stop } = realmWithAPasture();
  expect(housed()).toEqual([]);
  store.applyFacts([pet(1, PASTURE)] as never);
  store.applyFacts([pet(2, PASTURE)] as never);
  expect(readsSoFar()).toBe(0);
  frame();
  expect(housed()).toEqual([1n, 2n]);
  frame();
  expect(readsSoFar()).toBe(1);
  stop();
});

it("reads nothing again for a pet of another Realm", () => {
  const { store, frame, readsSoFar, stop } = realmWithAPasture();
  store.applyFacts([pet(3, PASTURE, OTHER_REALM)] as never);
  frame();
  expect(readsSoFar()).toBe(0);
  stop();
});

it("waits for the matching Realm and street plan before moving a pet into a new Pasture", () => {
  const { scene, store, housed, frame, stop } = realmWithAPasture();
  const ready = scene.village;
  scene.village = { ...ready, realmId: OTHER_REALM };
  store.applyFacts([pet(1, PASTURE)] as never);
  frame();
  expect(housed()).toEqual([]);
  scene.village = ready;
  const buildings = scene.buildings;
  scene.buildings = [];
  store.applyFacts([pet(2, PASTURE)] as never);
  frame();
  expect(housed()).toEqual([]);
  scene.buildings = buildings;
  scene.peopleVillage();
  expect(housed()).toEqual([1n, 2n]);
  stop();
});
