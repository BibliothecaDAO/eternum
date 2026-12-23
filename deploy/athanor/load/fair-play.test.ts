import { expect, test } from "bun:test";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import explorer from "../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { keepsClearOfPeople } from "./fair-play";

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

function clearAround(held: { siteOwner?: bigint; guard?: bigint; armyOwner?: bigint }) {
  const store = new NativeFactStore();
  store.applyFacts([
    structure(1, PERSON),
    structure(2, LOAD_PLAYER),
    structure(SITE, held.siteOwner ?? NOBODY),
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
  const world = {
    gameId: 2,
    setup: { store },
    projection: {
      getStructures: () => (held.armyOwner === undefined ? [{ entityId: SITE, hexCoords: SPOT }] : []),
      getArmies: () => (held.armyOwner === undefined ? [] : [{ entityId: ARMY, hexCoords: SPOT }]),
    },
  } as unknown as Parameters<typeof keepsClearOfPeople>[0];
  const isClear = keepsClearOfPeople(world, new Set([LOAD_PLAYER]), false);
  return [0, 1, 2, 3].map((away) => isClear({ col: SPOT.col + away, row: SPOT.row }));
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
