import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { NativeFactStore } from "../client/native-fact-store";
import type { GameSyncFact } from "../sync/game-sync-types";
import { setBuildingCount } from "../utils/packed-data";
import { ResourceManager } from "./resource-manager";

const { Some: BOARD } = release.definition.structures.board;
const BASE_STORES = [
  BOARD.settlement_resource_cap,
  BOARD.city_resource_cap,
  BOARD.kingdom_resource_cap,
  BOARD.empire_resource_cap,
].map((cap) => BigInt(cap) * RESOURCE_PRECISION_BIGINT);
const { Wheat, Labor, Knight, Archer, Paladin } = ResourcesIds;
const TROOPS = [Knight, Archer, Paladin];

const standing = (copies: Partial<Record<number, number>>) => {
  let counts = [0n, 0n, 0n, 0n];
  for (const [category, count] of Object.entries(copies)) counts = setBuildingCount(Number(category), counts, count!);
  return {
    StructureBuildingsMore: { game_id: 1, entity_id: 7, packed_counts_4: counts[3]! },
    StructureBuildings: {
      game_id: 1,
      entity_id: 7,
      packed_counts_1: counts[0]!,
      packed_counts_2: counts[1]!,
      packed_counts_3: counts[2]!,
      population: { current: 0, max: 0 },
    },
  };
};
const upsert = (key: string, models: Record<string, Record<string, unknown>>): GameSyncFact[] =>
  Object.entries(models).map(([model, value]) => ({ model, key, value }));
const realm = (level: number) => ({
  game_id: 1,
  entity_id: 7,
  owner: 0x111n,
  base: {
    category: 1,
    level,
    created_at: 0n,
    troop_max_guard_count: 0,
    troop_max_explorer_count: 0,
    starting_troops_granted: false,
  },
  resources_packed: 0n,
  metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
});

const boardRealm = () => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: 100 });
  store.applyFacts([
    ...upsert("0x1", { SliceRules: { ...release.definition.rules, game_id: 1, mode_rules: 0, day_unit_seconds: 0 } }),
    ...upsert("0x2", { BoardRules: { ...BOARD, game_id: 1 } }),
    ...upsert("0x3", { Structure: realm(0) }),
    ...upsert("0x6", standing({})),
    ...upsert("0x4", { ResourceWeight: { game_id: 1, entity_id: 7, capacity: (1n << 128n) - 1n, weight: 0n } }),
  ]);
  return { store, manager: new ResourceManager(store, 7, 1) };
};

const hold = (store: NativeFactStore, resource: ResourcesIds, balance: bigint, perSecond = 0n) =>
  store.applyFacts([
    ...upsert(`0xa${resource}`, {
      ResourceBalance: { game_id: 1, entity_id: 7, resource_type: resource, balance },
    }),
    ...upsert(`0xb${resource}`, {
      ResourceProduction: {
        game_id: 1,
        entity_id: 7,
        resource_type: resource,
        building_count: perSecond > 0n ? 1 : 0,
        production_rate: perSecond,
        output_amount_left: (1n << 128n) - 1n,
        last_settled_at: 100,
        remainder: 0,
      },
    }),
  ]);

describe("a board realm's store limits", () => {
  it("gives wheat, labor and every troop kind the castle's base store, and Essence none", () => {
    const { store, manager } = boardRealm();
    BASE_STORES.forEach((base, level) => {
      store.applyFacts(upsert("0x3", { Structure: realm(level) }));
      for (const resource of [Wheat, Labor, ...TROOPS]) expect(manager.storeLimit(resource)).toBe(base);
    });
    expect(manager.storeLimit(ResourcesIds.Essence)).toBeUndefined();
    expect(manager.storeLimit(ResourcesIds.Lords)).toBeUndefined();
    expect(() => manager.storeLimitAt(4, Wheat)).toThrow("Unknown castle level 4");
  });

  it("raises both goods with stables and scales each troop building only after research", () => {
    const { store, manager } = boardRealm();
    const base = BASE_STORES[2]!;
    store.applyFacts(
      upsert(
        "0x6",
        standing({
          [research.DONKEY_STABLE]: 2,
          [research.BARRACKS]: 1,
          [research.RANGE]: 1,
          [research.SCOUTS_LODGE]: 1,
        }),
      ),
    );
    expect(manager.storeLimitAt(2, Wheat)).toBe((base * 18n) / 10n);
    expect(manager.storeLimitAt(2, Labor)).toBe((base * 18n) / 10n);
    expect(manager.storeLimitAt(2, Knight)).toBe(base);
    store.applyFacts([
      ...upsert("0x7", { RealmResearch: { game_id: 1, structure_id: 7, row: research.PACK_LOAD_RESEARCH, level: 3 } }),
      ...upsert("0x8", {
        RealmResearch: { game_id: 1, structure_id: 7, row: research.TROOP_CAPACITY_RESEARCH, level: 2 },
      }),
    ]);
    expect(manager.storeLimitAt(2, Labor)).toBe(96000n * RESOURCE_PRECISION_BIGINT);
    for (const resource of TROOPS) expect(manager.storeLimitAt(3, resource)).toBe((BASE_STORES[3]! * 16n) / 10n);
    expect(manager.storageOfOneMore(research.DONKEY_STABLE, 2)).toBe((base * 7n) / 10n);
    expect(manager.storageOfOneMore(research.RANGE, 3)).toBe(BASE_STORES[3]! / 5n);
    expect(manager.storageOfOneMore(research.STOREROOM, 1)).toBeUndefined();
  });

  it("counts no store building on a realm whose buildings were never written, as the chain reads it", () => {
    const { store, manager } = boardRealm();
    store.applyFacts([{ model: "StructureBuildings", key: "0x6", value: null }]);
    expect(manager.storeLimit(Wheat)).toBe(BASE_STORES[0]);
  });

  it("keeps nothing more in a store at its limit, and shows it full", () => {
    const { store, manager } = boardRealm();
    hold(store, Wheat, BASE_STORES[0]!, RESOURCE_PRECISION_BIGINT);
    expect(manager.balanceWithProduction(200, Wheat)).toMatchObject({
      balance: Number(BASE_STORES[0]),
      hasReachedMaxCapacity: true,
      amountProducedLimited: 0n,
    });
  });

  it("shares the last room of the troop store by what each kind made, as the contract settles it", () => {
    const { store, manager } = boardRealm();
    const one = RESOURCE_PRECISION_BIGINT;
    const held = BASE_STORES[0]! - 60n * one;
    hold(store, Knight, 0n, 3n * one);
    hold(store, Archer, held, 2n * one);
    hold(store, Paladin, 0n, one);
    const troopsAt = (tick: number) => TROOPS.map((kind) => manager.balanceWithProduction(tick, kind)!);
    expect(troopsAt(105).map(({ balance }) => BigInt(balance))).toEqual([15n * one, held + 10n * one, 5n * one]);
    expect(troopsAt(105).map(({ hasReachedMaxCapacity }) => hasReachedMaxCapacity)).toEqual([false, false, false]);
    expect(troopsAt(205).map(({ balance }) => BigInt(balance))).toEqual([30n * one, held + 20n * one, 10n * one]);
    expect(troopsAt(205).map(({ hasReachedMaxCapacity }) => hasReachedMaxCapacity)).toEqual([true, true, true]);
  });

  it("has no limit of its own off a board", () => {
    const { store, manager } = boardRealm();
    store.applyFacts([{ model: "BoardRules", key: "0x2", value: null }]);
    expect(manager.storeLimit(Wheat)).toBeUndefined();
  });
});

describe("the Labor a removed building gives back", () => {
  const paid = 1_001n * RESOURCE_PRECISION_BIGINT;
  const half = paid / 2n;
  const refund = (manager: ResourceManager, category: number = research.FARM) =>
    manager.demolitionRefund({ category, labor_paid: paid }, 100);

  it("is half of what was paid, or what the store still has room for", () => {
    const { store, manager } = boardRealm();
    const cap = BASE_STORES[0]!;
    hold(store, Labor, 0n);
    expect(refund(manager)).toEqual({ back: half, storageFull: false });
    hold(store, Labor, cap - half);
    expect(refund(manager)).toEqual({ back: half, storageFull: false });
    hold(store, Labor, cap - 10n * RESOURCE_PRECISION_BIGINT);
    expect(refund(manager)).toEqual({ back: 10n * RESOURCE_PRECISION_BIGINT, storageFull: true });
    hold(store, Labor, cap);
    expect(refund(manager)).toEqual({ back: 0n, storageFull: true });
  });

  it("counts the room left once a removed stable no longer holds any", () => {
    const { store, manager } = boardRealm();
    store.applyFacts(upsert("0x6", standing({ [research.DONKEY_STABLE]: 1 })));
    hold(store, Labor, BASE_STORES[0]!);
    expect(refund(manager)).toEqual({ back: half, storageFull: false });
    expect(refund(manager, research.DONKEY_STABLE)).toEqual({ back: 0n, storageFull: true });
  });
});
