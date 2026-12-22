import { describe, expect, it, vi } from "vitest";
import { NativeFactStore } from "../client/native-fact-store";
import type { GameSyncFact } from "../sync/game-sync-types";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { canPayTroopRaise, readTroopRaiseCost } from "./troop-raise-cost";
import { followGameRelease } from "../client/game-release";
import { nativeFactSchemaIdentity } from "../../../../contracts/l3/world-native/schema/client.gen";
import retiredTown from "../client/fixtures/retired-town.json";
import { gameRegistryRow } from "../test-support/game-registry";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

vi.mock("../../../../deploy/release/native-release", async (original) => {
  const { NATIVE_RELEASES } = await original<typeof import("../../../../deploy/release/native-release")>();
  return { NATIVE_RELEASES: { frontier: { ...NATIVE_RELEASES.frontier, since: 1 } } };
});

const upsert = (key: string, model: string, value: Record<string, unknown>): GameSyncFact => ({ model, key, value });

const researched = (row: number, level: number) =>
  upsert(`0x8${row}`, "RealmResearch", { game_id: 1, structure_id: 7, row, level });

/** A realm holding `wheat`, its farm idle, on a game with or without a building board. */
const realm = (board: boolean, wheat: bigint) => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: null, timestamp: 100 });
  store.applyFacts([
    upsert("0xb", "Structure", {
      game_id: 1,
      entity_id: 7,
      owner: 1n,
      base: {
        category: 1,
        level: 3,
        troop_max_guard_count: 4,
        troop_max_explorer_count: 3,
        created_at: 0,
        starting_troops_granted: true,
      },
      metadata: { realm_id: 7, order: 1, has_wonder: false, village_realm: 0n, mine_kind: 0, deepest_depth: 0 },
      resources_packed: 0n,
    }),
    upsert("0x1", "SliceRules", { ...release.definition.rules, game_id: 1, mode_rules: 0, day_unit_seconds: 0 }),
    upsert("0x2", "ResourceWeight", {
      game_id: 1,
      entity_id: 7,
      capacity: 1000n * RESOURCE_PRECISION_BIGINT,
      weight: 0n,
    }),
    upsert("0x3", "ResourceBalance", { game_id: 1, entity_id: 7, resource_type: 35, balance: wheat }),
    upsert("0x4", "ResourceProduction", {
      remainder: 0,

      game_id: 1,
      entity_id: 7,
      resource_type: 35,
      building_count: 0,
      production_rate: 0n,
      output_amount_left: 0n,
      last_settled_at: 0,
    }),
    upsert("0x7", "ResourceRule", { game_id: 1, resource_type: 35, unit_weight: 1n, realm_rate: 0n, village_rate: 0n }),
    upsert("0x5", "ProductionRecipe", {
      game_id: 1,
      resource_type: 26,
      simple_output: RESOURCE_PRECISION_BIGINT,
      simple_inputs: [{ resource_type: 35, amount: 2n * RESOURCE_PRECISION_BIGINT }],
      complex_output: 0n,
      complex_inputs: [],
    }),
    ...(board
      ? [
          upsert("0x6", "BoardRules", {
            game_id: 1,
            demolition_refund_bps: 0,
            workshop_rate: 0n,
            output_step_bps: 2500,
            storage_step_bps: 5000,
            ration_step: RESOURCE_PRECISION_BIGINT / 4n,
            troop_store_deploys: 2,
            settlement_resource_cap: 6000,
            city_resource_cap: 18000,
            kingdom_resource_cap: 40000,
            empire_resource_cap: 80000,
          }),
        ]
      : []),
  ]);
  return store;
};

describe("troop raise cost", () => {
  it("charges a board realm its troops' recipe wheat and refuses it when the realm is short", () => {
    const store = realm(true, 10n * RESOURCE_PRECISION_BIGINT);
    const five = readTroopRaiseCost(store, 1, 7, 26, 5, 100);
    expect(five).toEqual([
      { resource: 35, amount: 10n * RESOURCE_PRECISION_BIGINT, held: 10n * RESOURCE_PRECISION_BIGINT },
    ]);
    expect(canPayTroopRaise(five)).toBe(true);
    expect(canPayTroopRaise(readTroopRaiseCost(store, 1, 7, 26, 6, 100))).toBe(false);
  });

  it("keeps the recipe cost unchanged by Conscription research", () => {
    const store = realm(true, 10n * RESOURCE_PRECISION_BIGINT);
    for (const level of [1, 5, 40]) {
      store.applyFacts([researched(research.CONSCRIPTION_RESEARCH, level)]);
      expect(readTroopRaiseCost(store, 1, 7, 26, 4, 100)![0]!.amount).toBe(8n * RESOURCE_PRECISION_BIGINT);
    }
  });

  it("rounds a fraction of a recipe up, as the contract never undercharges", () => {
    const store = realm(true, 0n);
    store.applyFacts([
      upsert("0x5", "ProductionRecipe", {
        game_id: 1,
        resource_type: 26,
        simple_output: 3n,
        simple_inputs: [{ resource_type: 35, amount: 2n }],
        complex_output: 0n,
        complex_inputs: [],
      }),
    ]);
    expect(readTroopRaiseCost(store, 1, 7, 26, 1, 100)![0]!.amount).toBe((2n * RESOURCE_PRECISION_BIGINT + 2n) / 3n);
  });

  it("charges the recipe in full on a game without a board, as Blitz does", () => {
    const five = readTroopRaiseCost(realm(false, 0n), 1, 7, 26, 5, 100);
    expect(five).toEqual([{ resource: 35, amount: 10n * RESOURCE_PRECISION_BIGINT, held: 0n }]);
    expect(canPayTroopRaise(five)).toBe(false);
  });

  it("costs nothing for troops whose recipe takes nothing when they join an army", () => {
    const store = realm(false, 0n);
    store.applyFacts([
      upsert("0x5", "ProductionRecipe", {
        game_id: 1,
        resource_type: 26,
        simple_output: 0n,
        simple_inputs: [],
        complex_output: 0n,
        complex_inputs: [],
      }),
    ]);
    expect(readTroopRaiseCost(store, 1, 7, 26, 5, 100)).toEqual([]);
  });

  it("is unknown while the realm's holding is", () => {
    expect(readTroopRaiseCost(realm(true, 10n), 1, 8, 26, 5, 100)).toBeUndefined();
    expect(canPayTroopRaise(undefined)).toBe(false);
  });
});

it("takes the ration step off the wheat of a troop at every Rations level, and nothing before the first", () => {
  const store = realm(true, 100n * RESOURCE_PRECISION_BIGINT);
  store.applyFacts([researched(research.CONSCRIPTION_RESEARCH, 5)]);
  for (let level = 0; level <= 5; level++) {
    if (level > 0) store.applyFacts([researched(research.RATIONS_RESEARCH, level)]);
    expect(readTroopRaiseCost(store, 1, 7, 26, 4, 100)).toEqual([
      { resource: 35, amount: BigInt(8 - level) * RESOURCE_PRECISION_BIGINT, held: 100n * RESOURCE_PRECISION_BIGINT },
    ]);
  }
  store.applyFacts([
    { model: "RealmResearch", key: `0x8${research.RATIONS_RESEARCH}`, value: null },
    { model: "Structure", key: "0xb", value: null },
  ]);
  expect(readTroopRaiseCost(store, 1, 7, 26, 4, 100)).toBeUndefined();
});

it("keeps fractional Rations discounts when the recipe is expressed in whole units", () => {
  const store = realm(true, 100n * RESOURCE_PRECISION_BIGINT);
  store.applyFacts([
    researched(research.RATIONS_RESEARCH, 1),
    upsert("0x5", "ProductionRecipe", {
      game_id: 1,
      resource_type: 26,
      simple_output: 1n,
      simple_inputs: [{ resource_type: 35, amount: 2n }],
      complex_output: 0n,
      complex_inputs: [],
    }),
  ]);
  expect(readTroopRaiseCost(store, 1, 7, 26, 1, 100)![0]!.amount).toBe((7n * RESOURCE_PRECISION_BIGINT) / 4n);
});

for (const historical of [true, false]) {
  it(`refuses a retired release before forecasting a Rations discount: historical=${historical}`, async () => {
    const store = realm(true, 10n * RESOURCE_PRECISION_BIGINT);
    store.applyFacts([
      researched(research.RATIONS_RESEARCH, 1),
      upsert("0x6", "BoardRules", {
        ...store.require("BoardRules", { game_id: 1 }),
        ration_step: RESOURCE_PRECISION_BIGINT / 5n,
      }),
      upsert("0x9", "GameRelease", { game_id: 1, created_release_id: 1, release_id: 2 }),
      upsert("0xa", "GameRegistry", gameRegistryRow()),
    ]);
    const gate = followGameRelease(
      store,
      {
        gameId: 1,
        schemaIdentity: nativeFactSchemaIdentity,
        shard: {
          url: "http://shard.test",
          releases: {
            "1": { schema: historical ? retiredTown.schemaIdentity : nativeFactSchemaIdentity, family: 1, previous: 0 },
            "2": { schema: nativeFactSchemaIdentity, family: 1, previous: 1 },
          },
        },
      },
      () => undefined,
    );
    let forecast: ReturnType<typeof readTroopRaiseCost>;
    const reading = gate.ready().then(() => (forecast = readTroopRaiseCost(store, 1, 7, 26, 5, 100)));
    try {
      if (historical) {
        await expect(reading).rejects.toThrow("release 1");
        expect(forecast).toBeUndefined();
      } else {
        expect(await reading).toEqual([
          { resource: 35, amount: 9n * RESOURCE_PRECISION_BIGINT, held: 10n * RESOURCE_PRECISION_BIGINT },
        ]);
      }
    } finally {
      gate.dispose();
    }
  });
}
