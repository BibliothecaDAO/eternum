import { expect, test } from "bun:test";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import explorer from "../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { isClearOf, isLevelFree, knowsEveryOwner, placesOfPeople } from "./fair-play";

const [PERSON, LOAD_PLAYER, NOBODY] = [0x111n, 0x222n, 0n];
const HOME_OF = { [`${PERSON}`]: 1, [`${LOAD_PLAYER}`]: 2, [`${NOBODY}`]: 0 };
const SPOT = { col: 100, row: 100 };
const SITE = 3;
const ARMY = 4;

const structure = (entity_id: number, owner: bigint) => ({
  model: "Structure" as const,
  key: `2:${entity_id}`,
  value: {
    game_id: 2,
    entity_id,
    owner,
    resources_packed: 0,
    base: {
      category: 1,
      level: 0,
      created_at: 100,
      troop_max_guard_count: 0,
      troop_max_explorer_count: 0,
      starting_troops_granted: false,
    },
    metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
  },
});

interface Held {
  siteOwner?: bigint;
  guard?: bigint;
  armyOwner?: bigint;
  fallen?: true;
  missing?: number;
}

function worldWith(held: Held) {
  const store = new NativeFactStore();
  store.applyFacts([
    ...(held.missing === 1 ? [] : [structure(1, PERSON)]),
    structure(2, LOAD_PLAYER),
    ...(held.fallen ? [] : [structure(SITE, held.siteOwner ?? NOBODY)]),
    {
      model: "ExplorerTroops",
      key: `2:${ARMY}`,
      value: {
        ...explorer.expected.key,
        ...explorer.expected.value,
        game_id: 2,
        explorer_id: ARMY,
        owner: HOME_OF[`${held.armyOwner ?? NOBODY}`],
      },
    },
    ...(held.guard === undefined
      ? []
      : [
          {
            model: "GarrisonSlot" as const,
            key: `2:${SITE}:0`,
            value: { game_id: 2, structure_id: SITE, slot: 0, home: HOME_OF[`${held.guard}`] },
          },
        ]),
  ]);
  return {
    gameId: 2,
    setup: { store },
    projection: {
      getStructures: () =>
        held.armyOwner === undefined ? [{ entityId: SITE, hexCoords: SPOT, clearedSite: held.fallen }] : [],
      getArmies: () => (held.armyOwner === undefined ? [] : [{ entityId: ARMY, hexCoords: SPOT }]),
    },
  } as unknown as Parameters<typeof placesOfPeople>[0];
}

function clearAround(held: Held) {
  const people = placesOfPeople(worldWith(held), new Set([LOAD_PLAYER]), false);
  return [0, 1, 2, 3].map((away) => isClearOf(people, false, { col: SPOT.col + away, row: SPOT.row }));
}

const KEPT_CLEAR = [false, false, false, true];
const OPEN = [true, true, true, true];

test("a load player never acts within two tiles of what a person owns or guards", () => {
  expect(clearAround({ siteOwner: PERSON })).toEqual(KEPT_CLEAR);
  expect(clearAround({ guard: PERSON })).toEqual(KEPT_CLEAR);
  expect(clearAround({ armyOwner: PERSON })).toEqual(KEPT_CLEAR);
});

test("a load player may act against monsters and the other load players", () => {
  expect(clearAround({ siteOwner: NOBODY })).toEqual(OPEN);
  expect(clearAround({ siteOwner: LOAD_PLAYER, guard: LOAD_PLAYER })).toEqual(OPEN);
  expect(clearAround({ armyOwner: LOAD_PLAYER })).toEqual(OPEN);
  expect(clearAround({ armyOwner: NOBODY })).toEqual(OPEN);
});

test("a monster site that has fallen has no owner to know and stops nobody", () => {
  expect(knowsEveryOwner(worldWith({ fallen: true }))).toBe(true);
  expect(clearAround({ fallen: true })).toEqual(OPEN);
});

test("an army or a guard whose Realm is not known is told apart from monsters", () => {
  expect(knowsEveryOwner(worldWith({ armyOwner: PERSON, missing: 1 }))).toBe(false);
  expect(knowsEveryOwner(worldWith({ guard: PERSON, missing: 1 }))).toBe(false);
  expect(knowsEveryOwner(worldWith({ armyOwner: PERSON }))).toBe(true);
  expect(knowsEveryOwner(worldWith({ armyOwner: NOBODY }))).toBe(true);
});

test("a load player goes down only to a level where no person stands", () => {
  const rules = { spacing: 100 };
  const people = [{ col: 50, row: 350 }];
  expect([1, 2, 3].map((depth) => isLevelFree(people, rules, depth))).toEqual([true, true, false]);
  expect(isLevelFree([], rules, 3)).toBe(true);
});
