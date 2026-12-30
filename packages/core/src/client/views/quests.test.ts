import { gameRegistryRow } from "../../test-support/game-registry";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { FRAGMENT_SPEND_COMMANDS, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  nativeOffers,
  nativeQuestConstants,
  nativeResearchConstants,
} from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { nativeReleaseConstants } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { dailyQuest } from "../../utils/daily-quest";
import { dayAtIndex } from "../../utils/days";
import { setBuildingCount } from "../../utils/packed-data";
import { NativeFactStore } from "../native-fact-store";
import {
  fragmentCommandSold,
  fragmentsSold,
  questFitsAfterUpgrade,
  questRewardOverflow,
  readDailyQuest,
  readDailyQuestFragmentDrip,
  visibleFragmentsBalance,
} from "./quests";

const BONUS_SOURCES = {
  settled_realm: { model: "SettledRealm", key: "1:1", value: { game_id: 1, realm_id: 1, home: 7 } },
  seals: { model: "Seal", key: "1:0x111", value: { game_id: 1, account: "0x111", granted_at: 100 } },
  quest_boosts: { model: "QuestBoost", key: "1:0x111", value: { game_id: 1, account: "0x111", expires_at: 200 } },
} satisfies Record<string, Parameters<NativeFactStore["applyFacts"]>[0][number]>;

const WONDER_HELD = { model: "SettledRealm", key: "1:538", value: { game_id: 1, realm_id: 538, home: 7 } } as const;

const SEED = 1n;
const questTargets = (kind: number) =>
  frontierSeasonOnePreset.dailyQuest.baseCounts.slice(kind * 4, kind * 4 + 4).map(BigInt);
const MAP_TARGETS = questTargets(nativeQuestConstants.MAP);
const BOARD = release.definition.structures.board.Some;
const SETTLEMENT_LABOR = BigInt(BOARD.settlement_resource_cap) * RESOURCE_PRECISION_BIGINT;

function chainBonusSources(): string[] {
  const source = readFileSync(
    new URL("../../../../../contracts/l3/world-native/src/logic/quests.cairo", import.meta.url),
    "utf8",
  );
  const body = source.match(/pub fn quest_bonus\([^]*?\n}\n/)![0];
  return [...body.matchAll(/\.(\w+)\.read\(|\b(settled_\w+)\(/g)].map((read) => read[1] ?? read[2]!).sort();
}

function fixture() {
  const store = new NativeFactStore();
  store.applyFacts([
    { model: "SliceRules", key: "1", value: { ...release.definition.rules, game_id: 1, day_unit_seconds: 100 } },
    {
      model: "GameRegistry",
      key: "1",
      value: gameRegistryRow({ scheduled_end_at: "10000", end_at: "10000", seed: String(SEED) }),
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
        base_counts: frontierSeasonOnePreset.dailyQuest.baseCounts,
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
  it("reads the calendar's quest, scoped zero, exact target and free-home reward, and none outside the season or its rules", () => {
    const { store, read } = fixture();
    expect(read()).toMatchObject({
      day: 0,
      reading: {
        known: {
          target: MAP_TARGETS[0],
          progress: 0n,
          quest: { id: nativeQuestConstants.MAP },
          state: "running",
          receipt: undefined,
          reward: { labor: 1000n * RESOURCE_PRECISION_BIGINT, essence: 1500n * RESOURCE_PRECISION_BIGINT },
        },
      },
    });
    expect([...store.rows("QuestProgress")]).toEqual([]);
    expect(readDailyQuest(store, 1, 7, 99)).toBeUndefined();
    expect(readDailyQuest(store, 1, 7, 10_000)).toBeUndefined();
    store.applyFacts([{ model: "QuestRules", key: "1", value: null }]);
    expect(readDailyQuest(store, 1, 7, 100)).toBeUndefined();
  });

  it("reads no quest in a game whose rules hold an earlier season's seven targets", () => {
    const { store, read } = fixture();
    const rules = store.require("QuestRules", { game_id: 1 });
    expect(read()).toMatchObject({ reading: { known: { quest: { id: nativeQuestConstants.MAP } } } });
    store.applyFacts([{ model: "QuestRules", key: "1", value: { ...rules, base_counts: [2, 2, 1, 1, 1, 3, 15] } }]);
    expect(read()).toBeUndefined();
  });

  it("keeps the level recorded at completion after the Realm upgrades, then reads the collection receipt", () => {
    const { store, read, progress } = fixture();
    progress(Number(MAP_TARGETS[0]), 1);
    const home = store.require("Structure", { game_id: 1, entity_id: 7 });
    store.applyFacts([{ model: "Structure", key: "1:7", value: { ...home, base: { ...home.base, level: 3 } } }]);
    expect(read()?.reading.known).toMatchObject({
      target: MAP_TARGETS[0],
      progress: MAP_TARGETS[0],
      state: "done",
      quest: { id: nativeQuestConstants.MAP },
      receipt: undefined,
      reward: { labor: 1000n * RESOURCE_PRECISION_BIGINT, essence: 1500n * RESOURCE_PRECISION_BIGINT },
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
      reward: { labor: 1000n * RESOURCE_PRECISION_BIGINT, essence: 1500n * RESOURCE_PRECISION_BIGINT },
      receipt: { amount: 1_000_000_000_000n, essence: 1_500_000_000_000n },
    });
  });

  it("reads every quest bonus source the chain's quest_bonus reads, and no other", () => {
    expect(Object.keys(BONUS_SOURCES).sort()).toEqual(chainBonusSources());
  });

  const ROWS = { ...BONUS_SOURCES, wonder: WONDER_HELD };
  const WONDER_HOME = { realm_id: 538, has_wonder: true };
  const COMBINED: {
    held: (keyof typeof ROWS)[];
    home?: typeof WONDER_HOME;
    source: string | null;
    percent: number;
  }[] = [
    { held: ["settled_realm"], source: "realm", percent: 25 },
    { held: ["wonder"], home: WONDER_HOME, source: "wonder", percent: 50 },
    { held: ["wonder"], source: null, percent: 0 },
    { held: ["settled_realm"], home: WONDER_HOME, source: null, percent: 0 },
    { held: ["seals"], source: "seal", percent: 50 },
    { held: ["quest_boosts"], source: "boost", percent: 50 },
    { held: ["settled_realm", "seals"], source: "seal", percent: 50 },
    { held: ["settled_realm", "quest_boosts"], source: "boost", percent: 50 },
    { held: ["wonder", "quest_boosts"], home: WONDER_HOME, source: "wonder", percent: 50 },
    { held: ["wonder", "quest_boosts"], source: "boost", percent: 50 },
    { held: ["wonder", "seals", "quest_boosts"], home: WONDER_HOME, source: "seal", percent: 50 },
  ];
  const LEVELS = [1, 2, 3, 4] as const;

  it.each(COMBINED.flatMap((one) => LEVELS.map((level) => ({ ...one, level }))))(
    "pays $held on home $home the highest bonus, $percent% on labor and Essence, once, at level $level, doubling at each level",
    ({ held, home, source, percent, level }) => {
      const { store, read, progress } = fixture();
      const row = store.require("Structure", { game_id: 1, entity_id: 7 });
      if (home)
        store.applyFacts([
          { model: "Structure", key: "1:7", value: { ...row, metadata: { ...row.metadata, ...home } } },
        ]);
      progress(Number(MAP_TARGETS[level - 1]), level);
      store.applyFacts(held.map((name) => ROWS[name]));
      const paid = (base: number) =>
        BigInt((base * 2 ** (level - 1) * (100 + percent)) / 100) * RESOURCE_PRECISION_BIGINT;
      expect(read()?.reading.known).toMatchObject({
        reward: { labor: paid(1000), essence: paid(1500) },
        boost: source === null ? null : { source, percent },
      });
    },
  );

  it("ignores an expired QuestBoost at or past its expiry timestamp", () => {
    const { store, read, progress } = fixture();
    progress(Number(MAP_TARGETS[1]), 2);
    store.applyFacts([
      { model: "QuestBoost", key: "1:0x111", value: { game_id: 1, account: "0x111", expires_at: 100 } },
    ]);
    expect(read()?.reading.known).toMatchObject({
      target: MAP_TARGETS[1],
      reward: { labor: 2000n * RESOURCE_PRECISION_BIGINT, essence: 3000n * RESOURCE_PRECISION_BIGINT },
      boost: null,
    });
  });

  it("does not infer a missing receipt or bonus from an incomplete snapshot", () => {
    const { store, read, progress } = fixture();
    progress(Number(MAP_TARGETS[0]), 1);
    store.setSnapshot({ gameId: 1, complete: false, actor: "0x111", timestamp: 100 });
    expect(read()?.reading.unknown).toBe("INCOMPLETE_SNAPSHOT: LaborGrant");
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
    expect(read()?.reading.unknown).toBe("INCOMPLETE_SNAPSHOT: Seal");
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 100 });
    expect(read()?.reading.known).toMatchObject({ state: "collected", reward: { labor: 1n, essence: 1n } });
  });

  it("does not synthesize progress outside the actor's expedition", () => {
    const { store, read } = fixture();
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x222", timestamp: 100 });
    expect(read()?.reading.unknown).toContain("OUTSIDE_SNAPSHOT_SCOPE: QuestProgress");
  });
});

describe("Upgrade, read from the Realm's last purchase", () => {
  const UPGRADE_DAY = Array.from({ length: 12 }, (_, day) => day).find(
    (day) => day > nativeQuestConstants.UPGRADE_DAYS_BEFORE && dailyQuest(SEED, day) === nativeQuestConstants.UPGRADE,
  )!;
  const upgradeFixture = (bought: number | null, level = 0) => {
    const { store } = fixture();
    const home = store.require("Structure", { game_id: 1, entity_id: 7 });
    store.applyFacts([
      { model: "Structure", key: "1:7", value: { ...home, base: { ...home.base, level } } },
      ...(bought === null
        ? []
        : [{ model: "QuestUpgrade" as const, key: "1:7", value: { game_id: 1, home: 7, day: bought } }]),
    ]);
    const { start } = dayAtIndex(
      { seed: SEED, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: 100 },
      UPGRADE_DAY,
    );
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: start });
    return { store, read: () => readDailyQuest(store, 1, 7, start)?.reading };
  };

  it.each([0, 1, nativeQuestConstants.UPGRADE_DAYS_BEFORE])("is done by a purchase %i game days old", (age) => {
    const { read } = upgradeFixture(UPGRADE_DAY - age, 1);
    expect(read()?.known).toMatchObject({
      quest: { id: nativeQuestConstants.UPGRADE },
      progress: 1n,
      target: questTargets(nativeQuestConstants.UPGRADE)[1],
      state: "done",
      reward: { labor: 2000n * RESOURCE_PRECISION_BIGINT, essence: 3000n * RESOURCE_PRECISION_BIGINT },
    });
  });

  it.each([UPGRADE_DAY - nativeQuestConstants.UPGRADE_DAYS_BEFORE - 1, null])(
    "runs when the last purchase was on day %s",
    (bought) => {
      expect(upgradeFixture(bought).read()?.known).toMatchObject({ progress: 0n, state: "running" });
    },
  );

  it("stays unknown while the last purchase is not known", () => {
    const { store, read } = upgradeFixture(null);
    store.applyFacts([
      {
        model: "QuestProgress",
        key: "1:7",
        value: { game_id: 1, home: 7, day: UPGRADE_DAY, progress: 0, completed_level: 0 },
      },
    ]);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x222", timestamp: 100 });
    expect(read()?.unknown).toBe("OUTSIDE_SNAPSHOT_SCOPE: QuestUpgrade");
  });
});

it("keeps a cap-clipped receipt below one whole unit exact", () => {
  const { store, read, progress } = fixture();
  progress(Number(MAP_TARGETS[0]), 1);
  store.applyFacts([
    {
      model: "LaborGrant",
      key: "1:7:0",
      value: { game_id: 1, home: 7, day: 0, account: "0x111", amount: 500_000_000n, essence: 250_000_000n },
    },
  ]);
  expect(read()?.reading.known).toMatchObject({
    state: "collected",
    reward: { labor: 500_000_000n, essence: 250_000_000n },
  });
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

function chainFragmentDripBody(): string {
  const source = readFileSync(
    new URL("../../../../../contracts/l3/world-native/src/logic/quests.cairo", import.meta.url),
    "utf8",
  );
  return source.match(/pub fn grant_daily_fragment_drip\([^]*?\n}\n/)![0];
}

function chainFragmentDripConstants(): string[] {
  return [...new Set([...chainFragmentDripBody().matchAll(/crate::fragments::(\w+)/g)].map((m) => m[1]!))].sort();
}

function chainFragmentDripReads(): string[] {
  return [...new Set([...chainFragmentDripBody().matchAll(/\.(\w+)\.read\(/g)].map((m) => m[1]!))].sort();
}

describe("daily quest fragment drip", () => {
  it("matches every storage read and fragment constant Cairo's grant_daily_fragment_drip uses, and no other", () => {
    expect(chainFragmentDripReads()).toEqual(["quest_boosts", "quest_drip_grants", "seals", "welcome_drip_claims"]);
    expect(chainFragmentDripConstants()).toEqual([
      "SEAL_DAILY_QUEST_FRAGMENTS",
      "ShopPackId",
      "WELCOME_PACK_DAILY_QUEST_FRAGMENTS",
      "offer",
    ]);
  });

  it("computes 0, +20 Seal, +20 Welcome Pack, +40 stacked, and ignores expired Welcome Pack", () => {
    const { store, read } = fixture();
    const seal = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
    const welcome = nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS;
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, 100)).toEqual({ known: { min: 0, max: 0 } });
    expect(read()?.reading.known?.reward.fragments).toEqual({ min: 0, max: 0 });

    store.applyFacts([BONUS_SOURCES.seals]);
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, 100)).toEqual({ known: { min: seal, max: seal } });
    expect(read()?.reading.known?.reward.fragments).toEqual({ min: seal, max: seal });

    store.applyFacts([BONUS_SOURCES.quest_boosts]);
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, 100)).toEqual({
      known: { min: seal + welcome, max: seal + welcome },
    });
    expect(read()?.reading.known?.reward.fragments).toEqual({ min: seal + welcome, max: seal + welcome });

    store.applyFacts([{ model: "Seal", key: "1:0x111", value: null }]);
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, 100)).toEqual({ known: { min: welcome, max: welcome } });
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, 200)).toEqual({ known: { min: 0, max: 0 } });
    expect(readDailyQuest(store, 1, 7, 200)?.reading.known?.reward.fragments).toEqual({ min: 0, max: 0 });
  });

  it("distinguishes exact Welcome Pack exhaustion after 5 full boost days from the purchase-day boundary", () => {
    const { store } = fixture();
    const seal = nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS;
    const welcome = nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS;
    const dayUnit = 4 * 3_600;
    const startMainAt = 1_000_000;
    const endAt = startMainAt + 21 * 20 * dayUnit;
    const calendar = { seed: SEED, startMainAt, scheduledEndAt: endAt, endAt, dayUnitSeconds: dayUnit };
    store.applyFacts([
      { model: "SliceRules", key: "1", value: { ...release.definition.rules, game_id: 1, day_unit_seconds: dayUnit } },
      {
        model: "GameRegistry",
        key: "1",
        value: gameRegistryRow({
          start_main_at: String(startMainAt),
          scheduled_end_at: String(endAt),
          end_at: String(endAt),
          seed: "5",
        }),
      },
      BONUS_SOURCES.seals,
    ]);
    const day2Start = dayAtIndex(calendar, 2).start;
    const boostStart = day2Start + 60;
    const boostExpires = boostStart + nativeOffers.Welcome.questBoostDays * 86_400;
    store.applyFacts([
      { model: "QuestBoost", key: "1:0x111", value: { game_id: 1, account: "0x111", expires_at: boostExpires } },
      {
        model: "LaborGrant",
        key: "1:7:0",
        value: { game_id: 1, home: 7, day: 0, account: "0x111", amount: 1n, essence: 1n },
      },
      {
        model: "LaborGrant",
        key: "1:7:1",
        value: { game_id: 1, home: 7, day: 1, account: "0x111", amount: 1n, essence: 1n },
      },
    ]);
    for (const day of [2, 3, 4, 5]) {
      store.applyFacts([
        {
          model: "LaborGrant",
          key: `1:7:${day}`,
          value: { game_id: 1, home: 7, day, account: "0x111", amount: 1n, essence: 1n },
        },
      ]);
    }
    const day6 = dayAtIndex(calendar, 6).start + 10;
    expect(day6).toBeLessThan(boostExpires);
    expect(readDailyQuest(store, 1, 7, day6)?.reading.known?.reward.fragments).toEqual({
      min: seal + welcome,
      max: seal + welcome,
    });

    store.applyFacts([
      {
        model: "LaborGrant",
        key: "1:7:6",
        value: { game_id: 1, home: 7, day: 6, account: "0x111", amount: 1n, essence: 1n },
      },
    ]);
    const day7 = dayAtIndex(calendar, 7).start + 10;
    expect(day7).toBeLessThan(boostExpires);
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, day7)).toEqual({
      known: { min: seal, max: seal + welcome },
    });
    expect(readDailyQuest(store, 1, 7, day7)?.reading.known?.reward.fragments).toEqual({
      min: seal,
      max: seal + welcome,
    });

    store.applyFacts([
      {
        model: "LaborGrant",
        key: "1:7:7",
        value: { game_id: 1, home: 7, day: 7, account: "0x111", amount: 1n, essence: 1n },
      },
    ]);
    const day8 = dayAtIndex(calendar, 8).start + 10;
    expect(day8).toBeLessThan(boostExpires);
    expect(readDailyQuestFragmentDrip(store, 1, 0x111n, day8)).toEqual({ known: { min: seal, max: seal } });
    expect(readDailyQuest(store, 1, 7, day8)?.reading.known?.reward.fragments).toEqual({ min: seal, max: seal });
  });

  it("omits fragments once collected or when another home already claimed the day's drip", () => {
    const { store, read, progress } = fixture();
    progress(Number(MAP_TARGETS[0]), 1);
    store.applyFacts([
      BONUS_SOURCES.seals,
      BONUS_SOURCES.quest_boosts,
      {
        model: "LaborGrant",
        key: "1:8:0",
        value: { game_id: 1, home: 8, day: 0, account: "0x111", amount: 1n, essence: 1n },
      },
    ]);
    expect(read()?.reading.known).toMatchObject({ state: "done", reward: { fragments: { min: 0, max: 0 } } });

    store.applyFacts([
      { model: "LaborGrant", key: "1:8:0", value: null },
      {
        model: "LaborGrant",
        key: "1:7:0",
        value: {
          game_id: 1,
          home: 7,
          day: 0,
          account: "0x111",
          amount: 1_500_000_000_000n,
          essence: 1_500_000_000_000n,
        },
      },
    ]);
    expect(read()?.reading.known).toMatchObject({ state: "collected", reward: { fragments: { min: 0, max: 0 } } });
  });
});

describe("quest reward storage overflow", () => {
  const reward = (labor: number, essence = 1500) => ({
    labor: BigInt(labor) * RESOURCE_PRECISION_BIGINT,
    essence: BigInt(essence) * RESOURCE_PRECISION_BIGINT,
  });

  function cappedFixture(laborBalance: bigint, stables = 0) {
    const { store } = fixture();
    const counts = setBuildingCount(nativeResearchConstants.DONKEY_STABLE, [0n, 0n, 0n, 0n], stables);
    store.applyFacts([
      {
        model: "StructureBuildingsMore",
        key: "0xe006",
        value: { game_id: 1, entity_id: 7, packed_counts_4: counts[3]! },
      },
      {
        model: "BoardRules",
        key: "0xe001",
        value: { ...BOARD, game_id: 1 },
      },
      {
        model: "StructureBuildings",
        key: "0xe002",
        value: {
          game_id: 1,
          entity_id: 7,
          packed_counts_1: counts[0]!,
          packed_counts_2: counts[1]!,
          packed_counts_3: counts[2]!,
          population: { current: 0, max: 0 },
        },
      },
      {
        model: "ResourceWeight",
        key: "0xe003",
        value: { game_id: 1, entity_id: 7, capacity: (1n << 128n) - 1n, weight: 0n },
      },
      {
        model: "ResourceBalance",
        key: "0xe004",
        value: { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor, balance: laborBalance },
      },
      {
        model: "ResourceBalance",
        key: "0xe005",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Essence,
          balance: 5000n * RESOURCE_PRECISION_BIGINT,
        },
      },
    ] as never);
    return store;
  }

  it("reports exact lost labor at cap, partial overflow, and zero when room or a stable fits the reward", () => {
    expect(questRewardOverflow(cappedFixture(SETTLEMENT_LABOR), 1, 7, reward(1500), 100)).toEqual({
      labor: 1500,
      essence: 0,
    });
    expect(
      questRewardOverflow(cappedFixture(SETTLEMENT_LABOR - 800n * RESOURCE_PRECISION_BIGINT), 1, 7, reward(1500), 100),
    ).toEqual({
      labor: 700,
      essence: 0,
    });
    expect(questRewardOverflow(cappedFixture(500n * RESOURCE_PRECISION_BIGINT), 1, 7, reward(1500), 100)).toEqual({
      labor: 0,
      essence: 0,
    });
    expect(questRewardOverflow(cappedFixture(SETTLEMENT_LABOR, 1), 1, 7, reward(1500), 100)).toEqual({
      labor: 0,
      essence: 0,
    });
  });

  it("tells whether the reward fits once the next castle is paid, by its cost and its storage", () => {
    const costs = [{ resource: ResourcesIds.Labor, amount: 4_000 }];
    const store = cappedFixture(SETTLEMENT_LABOR);
    const today = readDailyQuest(store, 1, 7, 100)!;
    const done = (completed_level: number) =>
      store.applyFacts([
        {
          model: "QuestProgress",
          key: "1:7:0",
          value: { game_id: 1, home: 7, day: today.day, progress: 0, completed_level },
        },
      ] as never);
    done(0);
    expect(questFitsAfterUpgrade(store, 1, 7, costs, 100)).toBe(false);
    done(1);
    expect(questFitsAfterUpgrade(store, 1, 7, costs, 100)).toBe(true);
    const full = SETTLEMENT_LABOR * 10n;
    store.applyFacts([
      {
        model: "ResourceBalance",
        key: "0xe004",
        value: { game_id: 1, entity_id: 7, resource_type: ResourcesIds.Labor, balance: full },
      },
    ] as never);
    expect(questFitsAfterUpgrade(store, 1, 7, costs, 100)).toBe(false);
  });

  it("ignores sub-unit dust and handles a larger reward or missing board rules safely", () => {
    expect(
      questRewardOverflow(
        cappedFixture(SETTLEMENT_LABOR - 1500n * RESOURCE_PRECISION_BIGINT + 400_000_000n),
        1,
        7,
        reward(1500),
        100,
      ),
    ).toEqual({
      labor: 0,
      essence: 0,
    });
    expect(
      questRewardOverflow(cappedFixture(SETTLEMENT_LABOR - 2000n * RESOURCE_PRECISION_BIGINT), 1, 7, reward(3000), 100),
    ).toEqual({
      labor: 1000,
      essence: 0,
    });
    const { store } = fixture();
    expect(questRewardOverflow(store, 1, 7, reward(1500), 100)).toEqual({ labor: 0, essence: 0 });
  });
});
