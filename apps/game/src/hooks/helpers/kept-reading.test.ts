import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { StructureType } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { keepLastReading } from "./kept-reading";

it("reads once for the same question at the same facts, and again when either changes", () => {
  const store = new NativeFactStore();
  let reads = 0;
  const read = keepLastReading((_store, realmId: number, tick: number) => ({ realmId, tick, read: ++reads }));

  const first = read(store, 7, 100);
  expect(read(store, 7, 100)).toBe(first);
  expect(read(store, 7, 101)).toEqual({ realmId: 7, tick: 101, read: 2 });
  store.applyFacts([
    {
      model: "Structure",
      key: "0x1:7",
      value: {
        game_id: 1,
        entity_id: 7,
        owner: "0x1",
        base: {
          troop_max_guard_count: 1,
          troop_max_explorer_count: 1,
          created_at: 1,
          category: StructureType.Realm,
          level: 0,
          starting_troops_granted: true,
        },
        resources_packed: "0",
        metadata: { realm_id: 7, order: 1, has_wonder: false, village_realm: 0, mine_kind: 0, deepest_depth: 0 },
      },
    },
  ] as never);
  expect(read(store, 7, 101)).toEqual({ realmId: 7, tick: 101, read: 3 });
  expect(read(new NativeFactStore(), 7, 101)).toEqual({ realmId: 7, tick: 101, read: 4 });
});
