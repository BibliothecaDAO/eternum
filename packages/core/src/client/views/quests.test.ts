import { gameRegistryRow } from "../../test-support/game-registry";
import { readFileSync } from "node:fs";
import { readBaneDay, readBaneEffects } from "./banes";
import { describe, expect, it } from "vitest";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { FRAGMENT_SPEND_COMMANDS, RESOURCE_PRECISION, worldBanes } from "@bibliothecadao/types";
import { nativeBaneConstants, nativeQuestConstants } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { dayAtIndex } from "../../utils/days";
import { NativeFactStore } from "../native-fact-store";
import { fragmentCommandSold, fragmentsSold, readDailyQuest, visibleFragmentsBalance } from "./quests";

const BONUS_SOURCES = {
  seals: { model: "Seal", key: "1:0x111", value: { game_id: 1, account: "0x111", granted_at: 100 } },
  holds_realm: { model: "SettledRealm", key: "1:123", value: { game_id: 1, realm_id: 123, home: 7 } },
  quest_boosts: { model: "QuestBoost", key: "1:0x111", value: { game_id: 1, account: "0x111", expires_at: 200 } },
} satisfies Record<string, Parameters<NativeFactStore["applyFacts"]>[0][number]>;

const BANE_DAY = frontierSeasonOnePreset.banes.quietDays;

function chainBonusSources(): string[] {
  const source = readFileSync(
    new URL("../../../../../contracts/l3/world-native/src/logic/quests.cairo", import.meta.url),
    "utf8",
  );
  const body = source.match(/pub fn labor_bonus\([^]*?\n}\n/)![0];
  return [...body.matchAll(/\.(\w+)\.read\(|\b(holds_\w+)\(/g)].map((read) => read[1] ?? read[2]!).sort();
}

function fixture() {
  const store = new NativeFactStore();
  store.applyFacts([
    { model: "SliceRules", key: "1", value: { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 } },
    {
      model: "GameRegistry",
      key: "1",
      value: gameRegistryRow({ scheduled_end_at: "10000", end_at: "10000", seed: "5" }),
    },
    {
      model: "SettlementRules",
      key: "1",
      value: {
        game_id: 1,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      },
    },
    {
      model: "QuestRules",
      key: "1",
      value: {
        game_id: 1,
        base_counts: [1, 1, 1, 1, 1, 2, 15],
        labor: 1000,
        essence: 1500,
        bonus_percent: 150,
      },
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
  ]);
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 100 });
  const read = () => readDailyQuest(store, 1, 7, 100);
  const progress = (amount: number, level: number) =>
    store.applyFacts([
      {
        model: "QuestProgress",
        key: "1:7:0",
        value: { game_id: 1, home: 7, day: 0, progress: amount, completed_level: level },
      },
    ]);
  return { store, read, progress };
}

describe("daily quest facts", () => {
  it("reads the calendar's quest, scoped zero, exact target and free-home reward", () => {
    const { store, read } = fixture();
    expect(read()).toMatchObject({
      day: 0,
      reading: {
        known: {
          target: 15n,
          progress: 0n,
          quest: { name: "Cartographers" },
          bane: null,
          state: "running",
          receipts: { ordinary: undefined, bonus: undefined },
          reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
        },
      },
    });
    expect([...store.rows("QuestProgress")]).toEqual([]);
  });

  it("keeps the level recorded at completion after the Realm upgrades, then reads the collection receipt", () => {
    const { store, read, progress } = fixture();
    progress(15, 1);
    const home = store.require("Structure", { game_id: 1, entity_id: 7 });
    store.applyFacts([{ model: "Structure", key: "1:7", value: { ...home, base: { ...home.base, level: 3 } } }]);
    expect(read()?.reading.known).toMatchObject({
      target: 15n,
      progress: 15n,
      state: "done",
      quest: { name: "Cartographers" },
      bane: null,
      receipts: { ordinary: undefined, bonus: undefined },
      reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
    });
    store.applyFacts([
      {
        model: "LaborGrant",
        key: "1:7:0",
        value: {
          game_id: 1,
          home: 7,
          day: 0,
          account: "0x111",
          amount: 1_000_000_000_000,
          essence: 1_500_000_000_000,
        },
      },
    ]);
    expect(read()?.reading.known).toMatchObject({
      state: "collected",
      reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
      receipts: { ordinary: { amount: 1_000_000_000_000n, essence: 1_500_000_000_000n } },
    });
  });

  it("reads every labor bonus source the chain's labor_bonus reads, and no other", () => {
    expect(Object.keys(BONUS_SOURCES).sort()).toEqual(chainBonusSources());
  });

  it.each(Object.entries(BONUS_SOURCES))(
    "applies only the labor bonus to a %s home at the completed level",
    (_, row) => {
      const { store, read, progress } = fixture();
      progress(30, 2);
      store.applyFacts([row]);
      expect(read()?.reading.known).toMatchObject({
        target: 30n,
        reward: { labor: 3000n * BigInt(RESOURCE_PRECISION), essence: 3000n * BigInt(RESOURCE_PRECISION) },
      });
    },
  );

  it("ignores an expired QuestBoost at or past its expiry timestamp", () => {
    const { store, read, progress } = fixture();
    progress(30, 2);
    store.applyFacts([
      { model: "QuestBoost", key: "1:0x111", value: { game_id: 1, account: "0x111", expires_at: 100 } },
    ]);
    expect(read()?.reading.known).toMatchObject({
      target: 30n,
      reward: { labor: 2000n * BigInt(RESOURCE_PRECISION), essence: 3000n * BigInt(RESOURCE_PRECISION) },
    });
  });

  it("does not infer a missing receipt or bonus from an incomplete snapshot", () => {
    const { store, read, progress } = fixture();
    progress(15, 1);
    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 100 });
    expect(read()?.reading.unknown).toBe("INCOMPLETE_SNAPSHOT: BaneRules");
    store.applyFacts([
      {
        model: "LaborGrant",
        key: "1:7:0",
        value: {
          game_id: 1,
          home: 7,
          day: 0,
          account: "0x111",
          amount: 1,
          essence: 1,
        },
      },
    ]);
    expect(read()?.reading.unknown).toBe("INCOMPLETE_SNAPSHOT: BaneRules");
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 100 });
    expect(read()?.reading.known).toMatchObject({ state: "collected", reward: { labor: 1n, essence: 1n } });
  });

  it("does not synthesize progress outside the actor's expedition", () => {
    const { store, read } = fixture();
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x222", timestamp: 100 });
    expect(read()?.reading.unknown).toContain("OUTSIDE_SNAPSHOT_SCOPE: QuestProgress");
  });

  it("has no quest before the season, after it, or for a preset without quest rules", () => {
    const { store } = fixture();
    expect(readDailyQuest(store, 1, 7, 99)).toBeUndefined();
    expect(readDailyQuest(store, 1, 7, 10_000)).toBeUndefined();
    store.applyFacts([{ model: "QuestRules", key: "1", value: null }]);
    expect(readDailyQuest(store, 1, 7, 100)).toBeUndefined();
  });
});

function worldQuestFixture() {
  const { store } = fixture();
  const calendar = { seed: 5n, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: 100 };
  const startsAt = dayAtIndex(calendar, BANE_DAY).start;
  store.applyFacts([
    { model: "HomeAspect", key: "0xd000", value: { game_id: 1, home: 7, aspect: 1 } },
    { model: "AspectActivity", key: "0xd001", value: { game_id: 1, aspect: 1, day: BANE_DAY - 1, active: 5 } },
    {
      model: "BaneRules",
      key: "0xd002",
      value: {
        game_id: 1,
        chance_step: frontierSeasonOnePreset.banes.chanceStep,
        quorum_percent: 40,
        beast_percent: 150,
        stamina_percent: 50,
        production_percent: 50,
        quest_counts: [3, 6, 9, 12, 20, 40, 60, 80, 2500, 6000, 10_000, 15_000],
      },
    },
    { model: "WorldBane", key: "0xd003", value: { game_id: 1, day: BANE_DAY, kind: nativeBaneConstants.ASH_FALL } },
  ]);
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: startsAt + 10 });
  const read = () => readDailyQuest(store, 1, 7, startsAt + 10);
  const finish = (level = 1, amount = [2500, 6000, 10_000, 15_000][level - 1]) =>
    store.applyFacts([
      {
        model: "QuestProgress",
        key: "0xd004",
        value: {
          game_id: 1,
          home: 7,
          day: BANE_DAY,
          progress: amount,
          completed_level: level,
        },
      },
    ]);
  const win = () =>
    store.applyFacts([
      {
        model: "BaneProgress",
        key: "0xd005",
        value: {
          game_id: 1,
          aspect: 1,
          day: BANE_DAY,
          completed: 2,
          ended_at: startsAt + 5,
        },
      },
    ]);
  const receipt = (model: "LaborGrant" | "BaneGrant", labor = 1000, essence = 1500) =>
    store.applyFacts([
      {
        model,
        key: "0xff10",
        value: {
          game_id: 1,
          home: 7,
          day: BANE_DAY,
          account: "0x111",
          amount: BigInt(labor) * BigInt(RESOURCE_PRECISION),
          essence: BigInt(essence) * BigInt(RESOURCE_PRECISION),
        },
      },
    ]);
  return { store, read, finish, win, receipt, startsAt };
}

describe("recorded bane quest rewards", () => {
  it("keeps the world quest after quorum and advertises both grants for a late first collection", () => {
    const { read, finish, win } = worldQuestFixture();
    expect(read()?.reading.known).toMatchObject({
      quest: { id: nativeQuestConstants.CULL },
      target: 2500n,
      state: "running",
      bane: { type: "world", required: 2, completed: 0 },
      reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
    });
    finish();
    win();
    expect(read()?.reading.known).toMatchObject({
      quest: { id: nativeQuestConstants.CULL },
      target: 2500n,
      state: "done",
      bane: { type: "world", required: 2, completed: 2 },
      reward: { labor: 2000n * BigInt(RESOURCE_PRECISION), essence: 3000n * BigInt(RESOURCE_PRECISION) },
    });
  });

  it("offers Collect again only after own completion and quorum, then retains both exact receipts", () => {
    const { read, finish, win, receipt } = worldQuestFixture();
    finish();
    receipt("LaborGrant");
    expect(read()?.reading.known?.state).toBe("collected");
    win();
    expect(read()?.reading.known).toMatchObject({
      state: "again",
      reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
    });
    receipt("BaneGrant", 250, 500);
    expect(read()?.reading.known).toMatchObject({
      state: "collected",
      reward: { labor: 1250n * BigInt(RESOURCE_PRECISION), essence: 2000n * BigInt(RESOURCE_PRECISION) },
      receipts: { bonus: { amount: 250n * BigInt(RESOURCE_PRECISION), essence: 500n * BigInt(RESOURCE_PRECISION) } },
    });
  });

  it("uses the bane's level table and freezes the completion level when the home upgrades", () => {
    const { store, read, finish, win } = worldQuestFixture();
    finish(2);
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    store.applyFacts([
      { model: "Structure", key: "1:7", value: { ...realm, base: { ...realm.base, level: 3 } } },
      { model: "Seal", key: "0xd006", value: { game_id: 1, account: "0x111", granted_at: 100 } },
    ]);
    win();
    expect(read()?.reading.known).toMatchObject({
      target: 6000n,
      reward: { labor: 6000n * BigInt(RESOURCE_PRECISION), essence: 6000n * BigInt(RESOURCE_PRECISION) },
    });
  });

  it("leaves the whole quest unknown when its recorded roll or second receipt is not known", () => {
    const { store, read, finish, win, receipt } = worldQuestFixture();
    store.applyFacts([{ model: "WorldBane", key: "0xd003", value: null }]);
    expect(read()?.reading).toEqual({ unknown: "UNROLLED_WORLD_DAY" });
    store.applyFacts([
      { model: "WorldBane", key: "0xd003", value: { game_id: 1, day: BANE_DAY, kind: nativeBaneConstants.ASH_FALL } },
    ]);
    finish();
    win();
    receipt("LaborGrant");
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x222", timestamp: 100 });
    expect(read()?.reading.unknown).toContain("OUTSIDE_SNAPSHOT_SCOPE: BaneGrant");
  });

  it("uses a rival's quest and never adds a world reward to a completed team bane", () => {
    const { store, read, finish, win, receipt } = worldQuestFixture();
    store.applyFacts([
      { model: "FirstTeamBane", key: "0xd007", value: { game_id: 1, issued_day: 0 } },
      {
        model: "TeamBane",
        key: "0xd008",
        value: { game_id: 1, aspect: 1, day: BANE_DAY, source: 2, issued_day: 0, quest: nativeQuestConstants.STAND },
      },
    ]);
    finish(1, 3);
    win();
    expect(read()?.reading.known).toMatchObject({
      quest: { id: nativeQuestConstants.STAND },
      bane: { type: "team", source: 2 },
      target: 3n,
      state: "done",
      reward: { labor: 1000n * BigInt(RESOURCE_PRECISION), essence: 1500n * BigInt(RESOURCE_PRECISION) },
    });
    receipt("LaborGrant");
    expect(read()?.reading.known?.state).toBe("collected");
  });
  it("keeps a cap-clipped receipt below one whole unit exact", () => {
    const { store, read, finish, win, receipt } = worldQuestFixture();
    finish();
    win();
    receipt("LaborGrant", 0, 0);
    store.applyFacts([
      {
        model: "BaneGrant",
        key: "0xff10",
        value: {
          game_id: 1,
          home: 7,
          day: BANE_DAY,
          account: "0x111",
          amount: 500_000_000n,
          essence: 250_000_000n,
        },
      },
    ]);
    expect(read()?.reading.known).toMatchObject({
      state: "collected",
      reward: { labor: 500_000_000n, essence: 250_000_000n },
    });
  });
});

const calendar = { seed: 5n, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: 100 };
const firstDay = dayAtIndex(calendar, 0);
const lastQuietDay = dayAtIndex(calendar, BANE_DAY - 1);
const baneDay = dayAtIndex(calendar, BANE_DAY);
const nextDay = dayAtIndex(calendar, BANE_DAY + 1);

function baneFixture() {
  const { store } = fixture();
  store.applyFacts([
    {
      model: "BaneRules",
      key: "1",
      value: {
        game_id: 1,
        chance_step: frontierSeasonOnePreset.banes.chanceStep,
        quorum_percent: 25,
        beast_percent: 150,
        stamina_percent: 50,
        production_percent: 50,
        quest_counts: [3, 6, 9, 12, 20, 40, 60, 80, 2500, 6000, 10000, 15000],
      },
    },
    { model: "HomeAspect", key: "1:7", value: { game_id: 1, home: 7, aspect: 1 } },
    { model: "AspectActivity", key: "1:1:0", value: { game_id: 1, aspect: 1, day: BANE_DAY - 1, active: 5 } },
    { model: "WorldBane", key: "1:0", value: { game_id: 1, day: BANE_DAY - 1, kind: 0 } },
    { model: "WorldBane", key: "1:1", value: { game_id: 1, day: BANE_DAY, kind: nativeBaneConstants.ASH_FALL } },
  ]);
  return store;
}

it("reads the recorded bane and ceiling quorum, keeping its quest after the effect ends", () => {
  const store = baneFixture();
  expect(readBaneDay(store, 1, 7, baneDay)).toEqual({
    known: {
      bane: {
        type: "world",
        kind: nativeBaneConstants.ASH_FALL,
        quest: nativeQuestConstants.CULL,
        aspect: 1,
        required: 2,
        completed: 0,
        endedAt: 0,
      },
    },
  });
  store.applyFacts([
    {
      model: "BaneProgress",
      key: "1:1:1",
      value: {
        game_id: 1,
        aspect: 1,
        day: BANE_DAY,
        completed: 2,
        ended_at: baneDay.start + 60,
      },
    },
  ]);
  expect(readBaneDay(store, 1, 7, baneDay).known?.bane).toMatchObject({
    quest: nativeQuestConstants.CULL,
    required: 2,
    completed: 2,
    endedAt: baneDay.start + 60,
  });
  expect(readBaneEffects(store, 1, 7, baneDay.start - 10, baneDay.start + 120)).toEqual({
    known: {
      productionPercent: 50,
      staminaPercent: 50,
      beastPercent: 150,
      windows: [{ kinds: [nativeBaneConstants.ASH_FALL], start: baneDay.start, end: baneDay.start + 60 }],
    },
  });
});

it("leaves the quest of a day no command has rolled yet unknown while its effects span the whole day", () => {
  const store = baneFixture();
  store.applyFacts([{ model: "WorldBane", key: "1:1", value: null }]);
  expect(readBaneDay(store, 1, 7, baneDay)).toEqual({ unknown: "UNROLLED_WORLD_DAY" });
  const effects = readBaneEffects(store, 1, 7, baneDay.start + 10, nextDay.start + 1);
  const anyBane = worldBanes.map(({ id }) => id);
  expect(effects.known?.windows).toEqual([
    { kinds: anyBane, start: baneDay.start + 10, end: baneDay.end },
    { kinds: anyBane, start: nextDay.start, end: nextDay.start + 1 },
  ]);
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: false, timestamp: baneDay.start });
  expect(readBaneDay(store, 1, 7, baneDay).unknown).toContain("INCOMPLETE_SNAPSHOT");
  expect(readBaneEffects(store, 1, 7, baneDay.start, baneDay.start + 1).unknown).toContain("INCOMPLETE_SNAPSHOT");
});

it("reads the day after a world bane as ordinary before its roll, as the chain's chance is then zero", () => {
  const store = baneFixture();
  expect(readBaneDay(store, 1, 7, nextDay)).toEqual({ known: { bane: null } });
  expect(readBaneEffects(store, 1, 7, nextDay.start, nextDay.start + 1).known?.windows).toEqual([]);
});

it("ends a zero-quorum effect at day start while retaining the bane quest", () => {
  const store = baneFixture();
  store.applyFacts([{ model: "AspectActivity", key: "1:1:0", value: null }]);
  expect(readBaneDay(store, 1, 7, baneDay).known?.bane).toMatchObject({
    quest: nativeQuestConstants.CULL,
    required: 0,
    endedAt: baneDay.start,
  });
  expect(readBaneEffects(store, 1, 7, baneDay.start, baneDay.end)).toEqual({
    known: {
      productionPercent: 50,
      staminaPercent: 50,
      beastPercent: 150,
      windows: [],
    },
  });
});

it("keeps today's world bane when the first team bane is issued, then reads tomorrow's team quest", () => {
  const store = baneFixture();
  store.applyFacts([
    { model: "FirstTeamBane", key: "1", value: { game_id: 1, issued_day: BANE_DAY } },
    {
      model: "TeamBane",
      key: "1:1:2",
      value: {
        game_id: 1,
        aspect: 1,
        day: BANE_DAY + 1,
        source: 2,
        issued_day: BANE_DAY,
        quest: nativeQuestConstants.STAND,
      },
    },
    { model: "AspectActivity", key: "1:1:1", value: { game_id: 1, aspect: 1, day: BANE_DAY, active: 5 } },
  ]);
  expect(readBaneDay(store, 1, 7, baneDay).known?.bane).toMatchObject({
    type: "world",
    quest: nativeQuestConstants.CULL,
  });
  expect(readBaneDay(store, 1, 7, nextDay).known?.bane).toEqual({
    type: "team",
    source: 2,
    quest: nativeQuestConstants.STAND,
    aspect: 1,
    required: 2,
    completed: 0,
    endedAt: 0,
  });
  expect(readBaneEffects(store, 1, 7, nextDay.start, nextDay.end)).toEqual({
    known: { productionPercent: 50, staminaPercent: 50, beastPercent: 150, windows: [] },
  });
});

it("waits for optional-rule absence before showing ordinary quests or production", () => {
  const { store, read } = fixture();
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: false, timestamp: 100 });
  expect(readBaneDay(store, 1, 7, firstDay)).toEqual({ unknown: "INCOMPLETE_SNAPSHOT: BaneRules" });
  expect(readBaneEffects(store, 1, 7, 100, 101)).toEqual({ unknown: "INCOMPLETE_SNAPSHOT: BaneRules" });
  expect(read()?.reading).toEqual({ unknown: "INCOMPLETE_SNAPSHOT: BaneRules" });
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: true, timestamp: 100 });
  expect(readBaneDay(store, 1, 7, firstDay)).toEqual({ known: { bane: null } });
  expect(readBaneEffects(store, 1, 7, 100, 101)).toEqual({
    known: { windows: [], productionPercent: 100, staminaPercent: 100, beastPercent: 100 },
  });
  expect(read()?.reading.known?.quest.id).toBe(nativeQuestConstants.REVEALS);
});

it("keeps a world bane a quiet day recorded before the quiet days began, as the chain reads its stored roll", () => {
  const store = baneFixture();
  store.applyFacts([
    { model: "WorldBane", key: "1:0", value: { game_id: 1, day: BANE_DAY - 1, kind: nativeBaneConstants.ASH_FALL } },
  ]);
  expect(readBaneDay(store, 1, 7, lastQuietDay).known?.bane).toMatchObject({
    type: "world",
    kind: nativeBaneConstants.ASH_FALL,
  });
});

it("reads the first days as calm before any roll, as the chain rolls no world bane on them", () => {
  const store = baneFixture();
  store.applyFacts([{ model: "WorldBane", key: "1:0", value: null }]);
  expect(readBaneDay(store, 1, 7, lastQuietDay)).toEqual({ known: { bane: null } });
  expect(readBaneEffects(store, 1, 7, 100, baneDay.start).known?.windows).toEqual([]);
});

it("checks each fragment spend command bit individually against SliceRules.command_mask and SEAL_RELEASE", () => {
  const { store } = fixture();
  store.applyFacts([
    {
      model: "GameRelease",
      key: "1",
      value: {
        game_id: 1,
        release_id: nativeReleaseConstants.SEAL_RELEASE,
        created_release_id: nativeReleaseConstants.SEAL_RELEASE,
      },
    },
    {
      model: "SliceRules",
      key: "1",
      value: { ...release.definition.rules, game_id: 1, command_mask: BigInt(nativeCommandBits.BuySeal) },
    },
  ] as never);

  expect(fragmentsSold(store, 1)).toBe(true);
  for (const command of FRAGMENT_SPEND_COMMANDS) {
    expect(fragmentCommandSold(store, 1, command), command).toBe(command === "BuySeal");
  }

  store.applyFacts([
    {
      model: "GameRelease",
      key: "1",
      value: {
        game_id: 1,
        release_id: nativeReleaseConstants.SEAL_RELEASE - 1,
        created_release_id: nativeReleaseConstants.SEAL_RELEASE - 1,
      },
    },
  ] as never);
  expect(fragmentsSold(store, 1)).toBe(false);
  for (const command of FRAGMENT_SPEND_COMMANDS) {
    expect(fragmentCommandSold(store, 1, command), `${command} pre-seal`).toBe(false);
  }
});

it("always exposes positive held Fragments while hiding zero or unknown balances when the shop is closed", () => {
  expect(visibleFragmentsBalance(15, false)).toBe(15);
  expect(visibleFragmentsBalance(0, false)).toBeNull();
  expect(visibleFragmentsBalance(null, false)).toBeNull();
  expect(visibleFragmentsBalance(15, true)).toBe(15);
  expect(visibleFragmentsBalance(0, true)).toBe(0);
  expect(visibleFragmentsBalance(null, true)).toBeNull();
});
