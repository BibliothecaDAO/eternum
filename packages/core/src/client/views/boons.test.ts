import { expect, it } from "vitest";
import { RESOURCE_PRECISION_BIGINT, ResourcesIds } from "@bibliothecadao/types";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeResearchConstants as research } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { ResourceManager } from "../../managers/resource-manager";
import { gameRegistryRow } from "../../test-support/game-registry";
import { dayAtIndex } from "../../utils/days";
import { NativeFactStore } from "../native-fact-store";
import { BOON_KINDS, type BoonDay, boonPercent, foesSent, readWorkerRates, underBane } from "./boons";

const DAY_SECONDS = 100;
const TODAY = 3;
const calendar = { seed: 5n, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: DAY_SECONDS };
const today = dayAtIndex(calendar, TODAY);
const { travellerPercent, hunterPercent, workerPercent, warriorPercent } = frontierSeasonOnePreset.boons;
const RULES = {
  game_id: 1,
  traveller_percent: travellerPercent,
  hunter_percent: hunterPercent,
  worker_percent: workerPercent,
  warrior_percent: warriorPercent,
};
const STEPS = [travellerPercent, hunterPercent, workerPercent, warriorPercent];

function realm(given: Partial<BoonDay>, clock_scale = 1) {
  const store = new NativeFactStore();
  store.applyFacts([
    {
      model: "SliceRules",
      key: "1",
      value: { ...release.definition.rules, game_id: 1, day_unit_seconds: DAY_SECONDS, mode_rules: 0 },
    },
    {
      model: "GameRegistry",
      key: "1",
      value: gameRegistryRow({ scheduled_end_at: "10000", end_at: "10000", seed: "5", clock_scale }),
    },
    {
      model: "Structure",
      key: "1:7",
      value: {
        game_id: 1,
        entity_id: 7,
        owner: "0x111",
        resources_packed: 0,
        base: {
          category: 1,
          level: 0,
          created_at: 100,
          troop_max_guard_count: 0,
          troop_max_explorer_count: 0,
          starting_troops_granted: true,
        },
        metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
      },
    },
    { model: "HomeAspect", key: "1:7", value: { game_id: 1, home: 7, aspect: 1 } },
    { model: "BoonRules", key: "1", value: RULES },
    { model: "BoonDay", key: "1:1:3", value: { game_id: 1, aspect: 1, day: TODAY, boon: null, banes: [], ...given } },
  ]);
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: true, timestamp: today.start });
  return store;
}

it("raises a kind by its step under its Boon, lowers it under its Bane, the Warrior's counting foes, and cancels both", () => {
  BOON_KINDS.forEach((kind, index) => {
    const step = STEPS[index]!;
    const up = kind === "Warrior" ? 100 - step : 100 + step;
    const down = kind === "Warrior" ? 100 + step : 100 - step;
    const bane = { kind, sender: 2 };
    expect(boonPercent(RULES, { boon: kind, banes: [] }, kind)).toBe(up);
    expect(boonPercent(RULES, { boon: null, banes: [bane] }, kind)).toBe(down);
    expect(boonPercent(RULES, { boon: null, banes: [bane, { kind, sender: 3 }] }, kind)).toBe(down);
    expect(boonPercent(RULES, { boon: kind, banes: [bane] }, kind)).toBe(100);
    for (const other of BOON_KINDS.filter((each) => each !== kind))
      expect(boonPercent(RULES, { boon: kind, banes: [] }, other)).toBe(100);
  });
});

it("sends a guard of 4,000 with 3,400 under the Warrior's Boon and 4,600 under its Bane, in whole troops", () => {
  const troops = 4_000n * RESOURCE_PRECISION_BIGINT;
  expect(foesSent(troops, 100 - warriorPercent, RESOURCE_PRECISION_BIGINT)).toBe(3_400n * RESOURCE_PRECISION_BIGINT);
  expect(foesSent(troops, 100 + warriorPercent, RESOURCE_PRECISION_BIGINT)).toBe(4_600n * RESOURCE_PRECISION_BIGINT);
  const seven = 7n * RESOURCE_PRECISION_BIGINT;
  expect(foesSent(seven, 100 - warriorPercent, RESOURCE_PRECISION_BIGINT)).toBe(5n * RESOURCE_PRECISION_BIGINT);
});

it("holds a home under any uncancelled Bane, through its day alone", () => {
  const cursed = realm({ banes: [{ kind: "Warrior", sender: 2 }] });
  expect(underBane(cursed, 1, 7, today.start - 1)).toBe(false);
  expect(underBane(cursed, 1, 7, today.start)).toBe(true);
  expect(underBane(cursed, 1, 7, today.end - 1)).toBe(true);
  expect(underBane(cursed, 1, 7, today.end)).toBe(false);
  expect(underBane(realm({ boon: "Warrior" }), 1, 7, today.start)).toBe(false);
  expect(underBane(realm({ boon: "Warrior", banes: [{ kind: "Warrior", sender: 2 }] }), 1, 7, today.start)).toBe(false);
});

const rateToday = (store: NativeFactStore, resource: ResourcesIds, running: bigint) =>
  readWorkerRates(store, 1, 7, resource, running, today.start, today.start + 1).known?.windows[0]?.rate;

it("takes a Farm from 348 to 435 under the Worker's Boon and to 261 under its Bane", () => {
  expect(rateToday(realm({ boon: "Worker" }), ResourcesIds.Wheat, 348n)).toBe(435n);
  expect(rateToday(realm({ banes: [{ kind: "Worker", sender: 2 }] }), ResourcesIds.Wheat, 348n)).toBe(261n);
  expect(rateToday(realm({ boon: "Hunter" }), ResourcesIds.Wheat, 348n)).toBeUndefined();
});

it("adds the Worker's percent to the Doctrine's, 30% to 55%, on a game clock of any speed", () => {
  for (const clock_scale of [1, 12]) {
    const store = realm({ boon: "Worker" }, clock_scale);
    const rules = release.definition.economy.research.Some;
    const level = 3_000 / rules.doctrine_step_bps;
    store.applyFacts([
      { model: "ResearchRules", key: "1", value: { ...rules, game_id: 1 } },
      ...[
        { row: research.DOCTRINE_KIND, level: research.DOCTRINE_KNIGHTS },
        { row: research.DOCTRINE_RESEARCH, level },
      ].map((held) => ({
        model: "RealmResearch" as const,
        key: `1:7:${held.row}`,
        value: { game_id: 1, structure_id: 7, ...held },
      })),
    ] as never);
    expect(rateToday(store, ResourcesIds.Knight, 1_300n * BigInt(clock_scale))).toBe(1_550n * BigInt(clock_scale));
  }
});

it("leaves the castle's own labor out of the Worker's percent", () => {
  const store = realm({ boon: "Worker" });
  const castle = 1_000n;
  store.applyFacts([
    {
      model: "ResourceRule",
      key: "labor",
      value: { game_id: 1, resource_type: ResourcesIds.Labor, weight: 0, realm_rate: castle, village_rate: 0 },
    },
  ] as never);
  expect(rateToday(store, ResourcesIds.Labor, castle)).toBe(castle);
  expect(rateToday(store, ResourcesIds.Labor, castle + 400n)).toBe(castle + 500n);
});

it("settles each side of dawn at its own rate, days later as at once, and shows the rate of the moment", () => {
  const store = realm({ boon: "Worker" });
  const last_settled_at = today.start - 10;
  store.applyFacts([
    {
      model: "ResourceWeight",
      key: "weight",
      value: { game_id: 1, entity_id: 7, capacity: (1n << 128n) - 1n, weight: 0 },
    },
    {
      model: "ResourceBalance",
      key: "wood",
      value: { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Wood, balance: 0 },
    },
    {
      model: "ResourceProduction",
      key: "wood",
      value: {
        game_id: 1,
        entity_id: 7,
        resource_type: ResourcesIds.Wood,
        building_count: 1,
        production_rate: 100,
        output_amount_left: (1n << 128n) - 1n,
        last_settled_at,
        remainder: 0,
      },
    },
  ]);
  const manager = new ResourceManager(store, 7, 1);
  const made = (at: number) => manager.balanceWithProduction(at, ResourcesIds.Wood)?.balance;
  const day = today.end - today.start;
  expect(made(today.start + 4)).toBe(10 * 100 + 4 * 125);
  expect(made(today.end + 200)).toBe(10 * 100 + day * 125 + 200 * 100);
  expect(manager.productionData(ResourcesIds.Wood, today.start)?.productionPerSecond).toBe(125 / 1e9);
  expect(manager.productionData(ResourcesIds.Wood, today.end)?.productionPerSecond).toBe(100 / 1e9);
});
