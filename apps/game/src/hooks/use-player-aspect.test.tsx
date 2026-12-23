import { describe, expect, it } from "vitest";
import { aspects, StructureType } from "@bibliothecadao/types";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { playerAspectOf, readPlayerAspects } from "./use-player-aspect";

const SELF_ACCOUNT = "0x1100";

const realmRow = (entityId: number, owner: string) => ({
  model: "Structure",
  key: `0x1:${entityId}`,
  value: {
    game_id: 1,
    entity_id: entityId,
    owner,
    base: {
      troop_max_guard_count: 1,
      troop_max_explorer_count: 1,
      created_at: 1,
      category: StructureType.Realm,
      level: 0,
      starting_troops_granted: true,
    },
    resources_packed: "0",
    metadata: { realm_id: entityId, order: 1, has_wonder: false, village_realm: 0, mine_kind: 0, deepest_depth: 0 },
  },
});

const aspectRow = (home: number, aspect: number) => ({
  model: "HomeAspect",
  key: `0x1:${home}`,
  value: { game_id: 1, home, aspect },
});

describe("readPlayerAspects and playerAspectOf", () => {
  it("maps every catalog Aspect from NativeFactStore Structure and HomeAspect rows without network reads", () => {
    const store = new NativeFactStore();
    store.applyFacts([
      ...aspects.flatMap(({ id }, index) => [
        realmRow(10 + index, `0x${(0x500 + index).toString(16)}`),
        aspectRow(10 + index, id),
      ]),
      realmRow(99, "0x0"),
      aspectRow(99, 1),
    ] as never);

    const map = readPlayerAspects(store, 1);
    for (const [index, aspect] of aspects.entries()) {
      expect(playerAspectOf(map, `0x${(0x500 + index).toString(16)}`)).toBe(aspect.id);
    }
    expect(playerAspectOf(map, "0x0")).toBeNull();
    expect(playerAspectOf(map, "0x999")).toBeNull();
    expect(playerAspectOf(map, "")).toBeNull();
    expect(playerAspectOf(map, "not-a-felt")).toBeNull();
    expect(playerAspectOf(map, null)).toBeNull();
  });

  it("throws when a HomeAspect row carries an aspect id outside the catalog", () => {
    const store = new NativeFactStore();
    store.applyFacts([realmRow(10, SELF_ACCOUNT), aspectRow(10, 99)] as never);
    expect(() => readPlayerAspects(store, 1)).toThrow("Unknown Aspect 99");
  });
});
