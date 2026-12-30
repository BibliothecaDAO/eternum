import { gameRegistryRow } from "../../test-support/game-registry";
import { expect, it } from "vitest";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeOathConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { NativeFactStore } from "../native-fact-store";
import { dayAtIndex } from "../../utils/days";
import type { BoonDay } from "./boons";
import { readStaminaEffects } from "./stamina";

const calendar = { seed: 5n, startMainAt: 100, endAt: 10_000, scheduledEndAt: 10_000, dayUnitSeconds: 100 };
const TODAY = 3;
const day = dayAtIndex(calendar, TODAY);
const EPOCH = BigInt(TODAY);
const { travellerPercent, hunterPercent, workerPercent, warriorPercent } = frontierSeasonOnePreset.boons;
const BOON_STEPS = {
  traveller_percent: travellerPercent,
  hunter_percent: hunterPercent,
  worker_percent: workerPercent,
  warrior_percent: warriorPercent,
};
const SLOWED = (100 - travellerPercent) * 100;
const QUICKENED = (100 + travellerPercent) * 100;
const boonDay = (given: Partial<BoonDay>, day = TODAY) => ({
  game_id: 1,
  aspect: 1,
  day,
  boon: null,
  banes: [],
  ...given,
});

function fixture() {
  const store = new NativeFactStore();
  store.applyFacts([
    { model: "SliceRules", key: "1", value: { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 } },
    {
      model: "GameRegistry",
      key: "1",
      value: gameRegistryRow({ seed: "5", scheduled_end_at: "10000", end_at: "10000" }),
    },
    {
      model: "SettlementRules",
      key: "1",
      value: { game_id: 1, registration_start: 1, registration_limit: 2, spacing: 10, mode: "Single" },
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
          starting_troops_granted: false,
        },
        metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
      },
    },
    { model: "HomeAspect", key: "1:7", value: { game_id: 1, home: 7, aspect: 1 } },
    { model: "BoonRules", key: "1", value: { game_id: 1, ...BOON_STEPS } },
    { model: "BoonDay", key: "1:1:3", value: boonDay({ banes: [{ kind: "Traveller", sender: 2 }] }) },
  ]);
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: true, timestamp: day.start });
  return store;
}

it("slows a day under the Traveller's Bane, quickens one under its Boon, and changes nothing under both or below", () => {
  const store = fixture();
  const windows = (depth = 0) => readStaminaEffects(store, 1, 7, EPOCH, day.start, depth, 0).known?.windows;
  const today = (given: Partial<BoonDay>) =>
    store.applyFacts([{ model: "BoonDay", key: "1:1:3", value: boonDay(given) }]);
  expect(windows()).toEqual([{ start: day.start, end: day.end, rateBps: SLOWED }]);
  today({ boon: "Traveller" });
  expect(windows()).toEqual([{ start: day.start, end: day.end, rateBps: QUICKENED }]);
  expect(windows(3)).toEqual([]);
  today({ boon: "Traveller", banes: [{ kind: "Traveller", sender: 2 }] });
  expect(windows()).toEqual([]);
  today({ boon: "Hunter", banes: [{ kind: "Worker", sender: 2 }] });
  expect(windows()).toEqual([]);
});

it("ends a Boon's window with a game that finishes early", () => {
  const store = fixture();
  const game = store.require("GameRegistry", { game_id: 1 });
  store.applyFacts([{ model: "GameRegistry", key: "1", value: { ...game, end_at: day.start + 90 } }]);
  expect(readStaminaEffects(store, 1, 7, EPOCH, day.start, 0, 0)).toEqual({
    known: { until: day.start + 90, windows: [{ start: day.start, end: day.start + 90, rateBps: SLOWED }] },
  });
});

it("leaves a day's stamina unknown until its Boon row is known to be missing", () => {
  const store = fixture();
  store.applyFacts([{ model: "BoonDay", key: "1:1:3", value: null }]);
  expect(readStaminaEffects(store, 1, 7, EPOCH, day.start, 0, 0)).toEqual({ known: { until: day.end, windows: [] } });
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: false, timestamp: day.start });
  expect(readStaminaEffects(store, 1, 7, EPOCH, day.start, 0, 0).unknown).toContain("INCOMPLETE_SNAPSHOT");
});

it("speeds Enlightenment's hourly bonus up with the game's clock", () => {
  const store = fixture();
  const game = store.require("GameRegistry", { game_id: 1 });
  const enlightened = 1 << (nativeOathConstants.ENLIGHTENMENT - 1);
  const bonusAt = (clock_scale: number) => {
    store.applyFacts([{ model: "GameRegistry", key: "1", value: { ...game, clock_scale } }]);
    return readStaminaEffects(store, 1, 7, EPOCH, day.start, 3, enlightened).known?.bonusPerHour;
  };
  expect(bonusAt(1)).toBe(nativeOathConstants.ENLIGHTENMENT_REGEN_STAMINA);
  expect(bonusAt(12)).toBe(12 * nativeOathConstants.ENLIGHTENMENT_REGEN_STAMINA);
});

it("adds Enlightenment's flat hourly bonus beside the Traveller's Bane and in the Deep", () => {
  const store = fixture();
  const enlightened = 1 << (nativeOathConstants.ENLIGHTENMENT - 1);
  const bonusPerHour = nativeOathConstants.ENLIGHTENMENT_REGEN_STAMINA;
  expect(readStaminaEffects(store, 1, 7, EPOCH, day.start, 0, enlightened)).toEqual({
    known: { until: day.end, windows: [{ start: day.start, end: day.end, rateBps: SLOWED }], bonusPerHour },
  });
  expect(readStaminaEffects(store, 1, 7, EPOCH, day.start, 3, enlightened)).toEqual({
    known: { until: day.end, windows: [], bonusPerHour },
  });
});
