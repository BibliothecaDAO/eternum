import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { StructureType } from "@bibliothecadao/types";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { InGame } from "@/testing/in-game";
import { useNativeSelection } from "./use-native-facts";

const realm = (entityId: number, owner: string, level = 0) => ({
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
      level,
      starting_troops_granted: true,
    },
    resources_packed: "0",
    metadata: { realm_id: entityId, order: 1, has_wonder: false, village_realm: 0, mine_kind: 0, deepest_depth: 0 },
  },
});

const STRUCTURES = ["Structure"] as const;
const readOwnRealms = (store: NativeFactStore) =>
  [...store.rows("Structure")]
    .filter((row) => BigInt(row.owner) === 0x111n)
    .map((row) => ({ id: Number(row.entity_id), level: row.base.level }));

it("draws a player's realms again when one of theirs changes, and not when another player's does", () => {
  const store = new NativeFactStore();
  store.applyFacts([realm(7, "0x111"), realm(8, "0x222")] as never);
  const drawn: { id: number; level: number }[][] = [];
  const OwnRealms = () => {
    drawn.push(useNativeSelection(STRUCTURES, readOwnRealms));
    return null;
  };
  const root = createRoot(document.createElement("div"));
  act(() =>
    root.render(
      <InGame store={store}>
        <OwnRealms />
      </InGame>,
    ),
  );

  act(() => store.applyFacts([realm(8, "0x222", 2), realm(9, "0x333")] as never));
  expect(drawn).toEqual([[{ id: 7, level: 0 }]]);

  act(() => store.applyFacts([realm(7, "0x111", 1)] as never));
  expect(drawn).toEqual([[{ id: 7, level: 0 }], [{ id: 7, level: 1 }]]);
  act(() => root.unmount());
});
