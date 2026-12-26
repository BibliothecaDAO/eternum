import { describe, expect, it } from "vitest";
import { ResourcesIds, type VeilBossKind } from "@bibliothecadao/types";
import { nativeIdentifiers } from "../../../../../contracts/l3/world-native/schema/client.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { gameRegistryRow } from "../../test-support/game-registry";
import { dayAtIndex } from "../../utils/days";
import { NativeFactStore } from "../native-fact-store";
import {
  ACHIEVEMENT_PLACES,
  achievementCountsOf,
  type AchievementName,
  bestAchievements,
  readGloryStanding,
} from "./achievements";
import { readRealmCart } from "./realm-cart";
import { bossPowerStrength, readVeilBossStanding } from "./veil-boss-standing";

const UNIT = 1_000_000_000;
const TODAY = 3;
const today = dayAtIndex(
  { seed: 5n, startMainAt: 100, scheduledEndAt: 10_000, endAt: 10_000, dayUnitSeconds: 100 },
  TODAY,
);
const REALM = { game_id: 1, entity_id: 7n };

type Fact = Parameters<NativeFactStore["applyFacts"]>[0][number];

function realmWith(...facts: Fact[]) {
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
      value: { game_id: 1, registration_start: 1, registration_limit: 2, spacing: 1024, mode: "Single" },
    },
    { model: "HomeAspect", key: "1:7", value: { game_id: 1, home: 7, aspect: 1 } },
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
    ...facts,
  ]);
  store.setSnapshot({ gameId: 1, actor: "0x111", complete: true, timestamp: today.start });
  return store;
}

describe("the cart at the gate", () => {
  const cart = (day: number, wheat: number, labor: number): Fact => ({
    model: "RealmCart",
    key: "1:7",
    value: { game_id: 1, structure_id: 7, day, wheat, labor },
  });

  it("holds what waits today and is lost at the day's end", () => {
    const store = realmWith(cart(TODAY, 1_200 * UNIT, 0));
    expect(readRealmCart(store, REALM, today.end - 1)).toEqual({
      waiting: [{ resource: ResourcesIds.Wheat, amount: BigInt(1_200 * UNIT) }],
      lostAt: today.end,
    });
    expect(readRealmCart(store, REALM, today.end)).toBeNull();
  });

  it("is not there with no row, an empty row or another day's row", () => {
    for (const store of [realmWith(), realmWith(cart(TODAY, 0, 0)), realmWith(cart(TODAY - 1, 5, 5))])
      expect(readRealmCart(store, REALM, today.start)).toBeNull();
  });
});

describe("the Veil boss of the day", () => {
  const boss = (value: { points: number; troops_counted?: number; beaten?: boolean; epoch?: number }): Fact => ({
    model: "VeilBoss",
    key: `1:7:${value.epoch ?? TODAY}`,
    value: {
      game_id: 1,
      structure_id: 7,
      epoch: TODAY,
      kind: "Hydra",
      troops_counted: 0,
      site_id: 90,
      beaten: false,
      ...value,
    },
  });

  it("says what its points are worth now and at most, and the troops to beat for the next", () => {
    const store = realmWith(boss({ points: 18, troops_counted: 400 * UNIT }));
    expect(readVeilBossStanding(store, REALM, today.start)).toEqual({
      kind: "Hydra",
      siteId: 90n,
      beaten: false,
      now: { points: 18, troops: 18_000, fragments: 18, power: 18 },
      most: { points: 30, troops: 30_000, fragments: 30, power: 30 },
      troopsToNextPoint: 600,
      leavesAt: today.end,
      tickSeconds: release.definition.rules.tick_config.armies_tick_in_seconds,
    });
  });

  it("has no next point once beaten or at the most, and is unknown before an army lands in the Veil", () => {
    for (const settled of [boss({ points: 12, beaten: true }), boss({ points: 30 })])
      expect(readVeilBossStanding(realmWith(settled), REALM, today.start)?.troopsToNextPoint).toBeNull();
    expect(readVeilBossStanding(realmWith(), REALM, today.start)).toBeNull();
    expect(readVeilBossStanding(realmWith(boss({ points: 12 })), REALM, today.end)).toBeNull();
  });

  it("gives each power the strength the rules name at 10 and at 30 points", () => {
    const strengths: Record<VeilBossKind, [number, number]> = {
      Hydra: [10, 30],
      Wyvern: [5, 15],
      Ammit: [10, 30],
      Kappa: [10, 30],
      Kitsune: [5, 15],
      Basilisk: [90, 70],
    };
    for (const [kind, expected] of Object.entries(strengths) as [VeilBossKind, [number, number]][])
      expect(
        [10, 30].map((points) => bossPowerStrength({ kind, points })),
        kind,
      ).toEqual(expected);
  });
});

describe("a Realm's Glory", () => {
  const counted = (achievement: number, count: number): Fact => ({
    model: "Achievement",
    key: `1:7:${achievement}`,
    value: { game_id: 1, entity_id: 7, achievement, count },
  });
  const standingOf = (store: NativeFactStore) => {
    const read = readGloryStanding(store, REALM);
    if (!read.known) throw new Error(read.unknown);
    const all = read.known.places.flatMap(({ achievements }) => achievements);
    return { ...read.known, of: (name: AchievementName) => all.find((each) => each.name === name) };
  };

  it("places each achievement of the contract once, 108 steps and 32,100 Glory in all", () => {
    const declared = Object.keys(nativeIdentifiers.achievement);
    expect(Object.values(ACHIEVEMENT_PLACES).flat().toSorted()).toEqual(declared.toSorted());
    const all = standingOf(realmWith()).places.flatMap(({ achievements }) => achievements);
    expect(all.reduce((sum, { steps }) => sum + steps.length, 0)).toBe(108);
    expect(all.reduce((sum, { steps }) => sum + (steps.length * (steps.length + 1) * 100) / 2, 0)).toBe(32_100);
  });

  it("shows each count in its own unit, the steps done and what the next one pays", () => {
    const standing = standingOf(
      realmWith(
        counted(5, 34),
        counted(10, 5_000 * UNIT),
        counted(1, 3),
        { model: "Renown", key: "1:7", value: { game_id: 1, entity_id: 7, earned: 1_800 * UNIT, quests: 7 } },
        {
          model: "RaceMember",
          key: "1:7",
          value: { game_id: 1, entity_id: 7, glory: 1_926 * UNIT, contribution: 12 * UNIT },
        },
      ),
    );
    expect(standing).toMatchObject({ glory: 1_926, renownPercent: 107, renownLimitPercent: 150 });
    expect(standing.of("FIGHTER")).toMatchObject({ count: 34, stepsDone: 2, next: { target: 50, glory: 300 } });
    expect(standing.of("CHAMPION")).toMatchObject({ count: 5_000, stepsDone: 2, next: { target: 10_000, glory: 300 } });
    expect(standing.of("ARCHIVIST")).toMatchObject({ count: 12, stepsDone: 1, next: { target: 25, glory: 200 } });
    expect(standing.of("CROWN")).toEqual({ name: "CROWN", count: 3, stepsDone: 3, steps: [1, 2, 3], next: null });
    expect(standing.of("SLAYER")).toMatchObject({ count: 0, stepsDone: 0, next: { target: 1, glory: 100 } });
  });

  it("keeps the best of every season, and names the season that first reached the step", () => {
    const seasonOf = (season: number, fights: number, height: number) => ({
      season,
      counts: achievementCountsOf([{ achievement: 5, count: BigInt(fights) }], BigInt(height * UNIT)),
    });
    const best = bestAchievements([seasonOf(4, 40, 0), seasonOf(3, 34, 30), seasonOf(2, 3, 12)]);
    const of = (name: AchievementName) =>
      best.flatMap(({ achievements }) => achievements).find((each) => each.name === name);
    expect(best.map(({ place }) => place)).toEqual(Object.keys(ACHIEVEMENT_PLACES));
    expect(of("FIGHTER")).toMatchObject({ count: 40, stepsDone: 2, bestIn: 3 });
    expect(of("ARCHIVIST")).toMatchObject({ count: 30, stepsDone: 2, bestIn: 3 });
    expect(of("CROWN")).toMatchObject({ count: 0, stepsDone: 0, bestIn: null });
  });

  it("stops Renown at 150%", () => {
    const store = realmWith({
      model: "Renown",
      key: "1:7",
      value: { game_id: 1, entity_id: 7, earned: 0, quests: 64 },
    });
    expect(standingOf(store).renownPercent).toBe(150);
  });
});
