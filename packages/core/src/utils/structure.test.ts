import { siteName, StructureType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("../managers/config-manager", () => ({ configManager: { getActiveGameId: () => 1 } }));
// A player's own renaming lives in their browser; none here.
vi.stubGlobal("localStorage", { getItem: () => null });

import { getStructureName } from "./entities";
import { presentedMineKind } from "./structure";

const mine = (entityId: number, mineKind: number) =>
  ({
    game_id: 1,
    entity_id: entityId,
    owner: 0n,
    base: { category: StructureType.Mine, level: 0 },
    metadata: { realm_id: 0, order: 0, mine_kind: mineKind },
  }) as never;

describe("the mine kind a structure is drawn as", () => {
  it("draws a mine by its own kind and no other structure as one, a Blitz rift named as the map does, never by its id", () => {
    const as = (category: StructureType) => ({ ...(mine(7, 0) as object), base: { category, level: 0 } }) as never;
    expect(presentedMineKind(mine(8, 2))).toBe(2);
    expect(getStructureName(mine(8, 2), { get: () => undefined } as never).name).toBe(siteName(8));
    expect(presentedMineKind(as(StructureType.Realm))).toBeUndefined();
    expect(presentedMineKind(as(StructureType.Rift))).toBeUndefined();
    expect(getStructureName(as(StructureType.Rift), { get: () => undefined } as never).name).toBe(siteName(7));
  });
});
