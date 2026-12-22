import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BiomeType,
  BiomeTypeToId,
  deepSites,
  ResourcesIds,
  StructureType,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { NativeFactStore } from "../client/native-fact-store";
import { ResourceManager } from "../managers/resource-manager";
import { DEEP_RULES, deepRingRates, deepRingRows } from "../test-support/deep-rules";
import { gameRegistryRow } from "../test-support/game-registry";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { nativeOathConstants, nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import {
  nativeReleaseConstants,
  nativeTilePackingConstants,
  type NativeModelName,
} from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeRowDefinitions } from "../client/native-row";
import {
  activeDeepSitePayPerMinute,
  currentArmy,
  currentResourceWeight,
  deepAlliesGarrison,
  deepArmyPoison,
  deepSiteRates,
  deepTerrain,
  deepTiles,
  projectedDeepResourcePayout,
} from "./deep";
import { armyCombatRefusal } from "./army-opponents";
import { nativeCommandBits } from "../../../../contracts/l3/world-native/schema/commands.gen";
import { deepSiteHolder, sitePay, readDeepSite } from "../client/views/deep-sites";
import { dayAtIndex } from "./days";
import { deepAxialToTile } from "./deep-geometry";
import { oathBit } from "./oaths";

const BOARD = release.definition.structures.board.Some;
const SETTLEMENT_LABOR = BigInt(BOARD.settlement_resource_cap) * RESOURCE_PRECISION_BIGINT;
const calendar = { startMainAt: 360, scheduledEndAt: 288360, endAt: 288360, dayUnitSeconds: 14400, seed: 1n };
const fixture = () => {
  const rows: Record<string, Record<string, unknown>[]> = {
    SliceRules: [
      {
        game_id: 7,
        day_unit_seconds: 14400,
        tick_config: { armies_tick_in_seconds: 60n },
        capacity_config: { troop_capacity: 10 },
      },
    ],
    SettlementRules: [{ game_id: 7, spacing: 1024 }],
    GameRegistry: [{ game_id: 7, start_main_at: 360n, scheduled_end_at: 288360n, end_at: 288360n, seed: 1n }],
    DeepRules: [
      {
        game_id: 7,
        loss_per_tick: RESOURCE_PRECISION_BIGINT,
        ring_spacing: 6,
        growth: [12, 24],
        edge_rings: 1,
        beasts: [0, 1, 2, 3].map((kind) => ({ count: 10n * RESOURCE_PRECISION_BIGINT, bow: kind % 2 === 1 })),
        building_pay: { center: 2, ring: 1 },
      },
    ],
    DeepDay: [{ game_id: 7, day: 0n, size: 1, points: [0, 1, 2, 3] }],
    DeepArmy: [{ game_id: 7, explorer_id: 11n, last_tick: 6n }],
    DeepTick: [{ game_id: 7, paid_tick: 6n }],
    ArmyDay: [{ game_id: 7, explorer_id: 11n, day: 0n }],
    ArmyProgress: [{ game_id: 7, explorer_id: 11n, logistics: 0, oath_slots: 1, oaths: 0, oath_pick: 0 }],
    ExplorerTroops: [{ game_id: 7, explorer_id: 11n, owner: 1n, troops: { count: 10n * RESOURCE_PRECISION_BIGINT } }],
    ResourceWeight: [{ game_id: 7, entity_id: 11n, weight: 0n, capacity: 100n * RESOURCE_PRECISION_BIGINT }],
    TileOccupancy: [{ game_id: 7, entity_id: 11n, col: 512, row: 3584, alt: false }],
    HomeAspect: [
      { game_id: 7, home: 1n, aspect: 1 },
      { game_id: 7, home: 2n, aspect: 1 },
    ],
  };
  const get = (model: NativeModelName, key: Record<string, unknown>) =>
    rows[model]?.find((row) =>
      nativeRowDefinitions[model].keys.every((name) => String(row[name]) === String(key[name])),
    );
  const store = {
    get,
    absenceKnown: () => ({ known: true }),
    require: (model: NativeModelName, key: Record<string, unknown>) => {
      const row = get(model, key);
      if (!row) throw new Error(`missing ${model}`);
      return row;
    },
    requireOrAbsent: (model: NativeModelName, key: Record<string, unknown>) => ({
      known: get(model, key) ?? { count: 0, level: 0 },
    }),
    entries: (model: string) => (rows[model] ?? []).map((row, index) => [String(index), row]),
    inGame: (model: string, gameId: number) => (rows[model] ?? []).filter((row) => row.game_id === gameId),
    entityOccupancy: (game_id: number, entity_id: bigint) =>
      rows.TileOccupancy?.find((row) => row.game_id === game_id && String(row.entity_id) === String(entity_id)),
  } as unknown as NativeFactStore;
  return { rows, store, army: store.require("ExplorerTroops", { game_id: 7, explorer_id: 11n }) };
};

describe("the shared Deep", () => {
  it("derives the current hexagon while terrain recognizes the largest Deep", () => {
    const { store, rows } = fixture();
    const tiles = [...deepTiles(store)];
    expect(tiles).toHaveLength(1801);
    expect(tiles).toContainEqual({ game_id: 7, alt: false, col: 536, row: 3584 });
    expect(tiles).not.toContainEqual({ game_id: 7, alt: false, col: 537, row: 3584 });
    expect(deepTerrain(store, tiles[0]!)).toEqual({
      data: BigInt(BiomeTypeToId[BiomeType.Underground]) * BigInt(nativeTilePackingConstants.BIOME_SCALE),
    });
    expect(deepTerrain(store, { ...tiles[0]!, col: 549, row: 3584 })).toBeUndefined();
    expect(deepTerrain(store, { ...tiles[0]!, alt: true })).toBeUndefined();
    rows.DeepRules = [];
    expect([...deepTiles(store)]).toEqual([]);
    expect(deepTerrain(store, tiles[0]!)).toBeUndefined();
  });

  it("projects count and capacity from the last paid tick without changing or charging the source twice", () => {
    const { store, army } = fixture();
    expect(currentArmy(store, army, 419).troops.count).toBe(10n * RESOURCE_PRECISION_BIGINT);
    const atTick = currentArmy(store, army, 420);
    expect(atTick.troops.count).toBe(9n * RESOURCE_PRECISION_BIGINT);
    expect(currentArmy(store, atTick, 480).troops.count).toBe(8n * RESOURCE_PRECISION_BIGINT);
    expect(army.troops.count).toBe(10n * RESOURCE_PRECISION_BIGINT);
    const weight = store.require("ResourceWeight", { game_id: 7, entity_id: 11n });
    expect(currentResourceWeight(store, weight, 480).capacity).toBe(80n * RESOURCE_PRECISION_BIGINT);
    expect(weight.capacity).toBe(100n * RESOURCE_PRECISION_BIGINT);
    expect(currentArmy(store, army, 960).troops.count).toBe(0n);
  });

  it("stops charging at the allocated day's end and rejects missing cursor prerequisites", () => {
    const { rows, store } = fixture();
    const end = dayAtIndex(calendar, 0).end;
    rows.DeepArmy![0]!.last_tick = BigInt(end / 60 - 1);
    const army = store.require("ExplorerTroops", { game_id: 7, explorer_id: 11n });
    expect(currentArmy(store, army, end + 3600).troops.count).toBe(9n * RESOURCE_PRECISION_BIGINT);
    rows.ArmyDay = [];
    expect(() => currentArmy(store, army, end)).toThrow("requires its rules and army facts");
  });

  it("refuses an army target when Battle is off or same Aspect, and allows rival Aspects", () => {
    const { rows, store, army } = fixture();
    const enemy = { ...army, explorer_id: 12n, owner: 2n };
    rows.ExplorerTroops!.push(enemy);
    rows.TileOccupancy!.push({ game_id: 7, entity_id: 12n, col: 513, row: 3584, alt: false });
    rows.SliceRules![0]!.command_mask = 0n;
    expect(armyCombatRefusal(store, army, enemy)).toBe("no-attack");
    rows.SliceRules![0]!.command_mask = BigInt(nativeCommandBits.Battle);
    expect(armyCombatRefusal(store, army, enemy)).toBe("allied");
    rows.HomeAspect![1]!.aspect = 2;
    expect(armyCombatRefusal(store, army, enemy)).toBeUndefined();
  });

  it("reads the highest live garrison first and restores next-day beasts", () => {
    const { rows, store } = fixture();
    rows.DeepSite = [{ game_id: 7, entity_id: 20n, kind: 0, ring: 0, day: 0n, aspect: 2 }];
    rows.Guard = [1, 3].map((slot) => ({
      game_id: 7,
      structure_id: 20n,
      slot,
      troops: { count: BigInt(slot * 5 + 4) * RESOURCE_PRECISION_BIGINT },
    }));
    rows.GarrisonSlot = [1, 3].map((slot) => ({ game_id: 7, structure_id: 20n, slot, home: BigInt(4 - slot) }));
    rows.Structure = [{ game_id: 7, entity_id: 20n, owner: 0x222n }];
    rows.TileOccupancy!.push({ game_id: 7, entity_id: 20n, col: 512, row: 3584, alt: false });
    const held = readDeepSite(store, 420, 20n, 7)!;
    expect(deepSiteHolder(store, held)).toBe(0x222n);
    expect(held).toMatchObject({
      settled: true,
      aspect: 2,
      buildingPay: 2,
      garrisons: [
        { slot: 3, home: 1n, troops: { count: 18n * RESOURCE_PRECISION_BIGINT } },
        { slot: 1, home: 3n, troops: { count: 8n * RESOURCE_PRECISION_BIGINT } },
      ],
    });
    const reset = readDeepSite(store, dayAtIndex(calendar, 0).end, 20n, 7)!;
    expect(deepSiteHolder(store, reset)).toBe(0n);
    expect(reset).toMatchObject({
      settled: false,
      beastTroops: 10n * RESOURCE_PRECISION_BIGINT,
      aspect: 0,
      garrisons: [],
    });
  });
});

describe("the ring table of a sized Deep", () => {
  const ringed = (size: number) => {
    const deep = fixture();
    deep.rows.DeepRules = [{ game_id: 7, ...DEEP_RULES, loss_per_tick: 0n, core_per_tick: 0n, mine_per_tick: 0n }];
    deep.rows.DeepRing = deepRingRows(7).map((row) => ({
      ...row,
      guard: BigInt(row.guard),
      poison: BigInt(row.poison),
      pay: BigInt(row.pay),
    }));
    deep.rows.DeepDay = [{ game_id: 7, day: 0n, size, points: [0, 1, 2, 3] }];
    return deep;
  };

  it("projects the contract's troops for a tile of each ring, a gate and the Dark, at both sizes", () => {
    const fields = readFileSync(
      new URL("../../../../contracts/l3/world-native/tests/fixtures/deep-map-poison.txt", import.meta.url),
      "utf8",
    )
      .trim()
      .split(/\s+/)
      .map(BigInt);
    const prime = (1n << 251n) + 17n * (1n << 192n) + 1n;
    const signed = (value: bigint) => Number(value > prime / 2n ? value - prime : value);
    const count = Number(fields.shift());
    const seen = new Set<string>();
    for (let index = 0; index < count; index++) {
      const [size, , q, r, poison, troops, minutes, left] = fields.splice(0, 8) as [
        bigint,
        bigint,
        bigint,
        bigint,
        bigint,
        bigint,
        bigint,
        bigint,
      ];
      const { rows, store } = ringed(Number(size));
      const tile = deepAxialToTile(1024, [signed(q), signed(r)]);
      Object.assign(rows.ExplorerTroops![0]!, { troops: { count: troops } });
      Object.assign(rows.TileOccupancy![0]!, tile);
      const army = store.require("ExplorerTroops", { game_id: 7, explorer_id: 11n });
      expect(deepArmyPoison(store, army)).toBe(poison);
      expect(currentArmy(store, army, 360 + Number(minutes) * 60).troops.count).toBe(left);
      seen.add(`${size}:${poison}`);
    }
    expect(fields).toEqual([]);
    expect(seen).toEqual(new Set(deepRingRows(7).map(({ size, poison }) => `${size}:${poison}`)));
  });

  it("gives a site its ring's guard, poison and pay, and pays a rich core its own rate", () => {
    const { rows, store } = ringed(2);
    rows.DeepSite = [
      { game_id: 7, entity_id: 50n, kind: nativeRuleConstants.DEEP_RICH_CORE, ring: 2, day: 0n, aspect: 1 },
      { game_id: 7, entity_id: 51n, kind: nativeRuleConstants.DEEP_CORE, ring: 3, day: 0n, aspect: 1 },
    ];
    rows.GarrisonSlot = [50n, 51n].map((structure_id) => ({ game_id: 7, structure_id, slot: 0, home: 1n }));
    rows.Guard = [50n, 51n].map((structure_id) => ({
      game_id: 7,
      structure_id,
      slot: 0,
      oaths: 0,
      troops: { count: 1000n * RESOURCE_PRECISION_BIGINT },
    }));
    const rates = rows.DeepSite.map((site) => deepSiteRates(store, site as never));
    const [rich, outer] = [deepRingRates(2, 2), deepRingRates(2, 3)];
    expect(rates.map(({ guard, poison, pay }) => [guard, poison, pay])).toEqual(
      [rich, outer].map(({ guard, poison, pay }) => [BigInt(guard), BigInt(poison), BigInt(pay)]),
    );
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 420)).toBe(
      BigInt(rich.pay) + BigInt(outer.pay),
    );
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Labor, 420)).toBe(0n);
  });

  it("fails loudly on a ring or a day the store does not hold", () => {
    const { rows, store } = ringed(1);
    const site = { game_id: 7, kind: nativeRuleConstants.DEEP_CORE, ring: 2, day: 0n };
    rows.DeepRing = [];
    expect(() => deepSiteRates(store, site)).toThrow("No ring 2");
    rows.DeepDay = [];
    expect(() => deepSiteRates(store, site)).toThrow("has no shared board");
  });
});

it("projects Vitriol's exact native troop vectors and refuses a missing progress record", async () => {
  const { deepArmyLife } = await import("./deep-army-life");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-deep-loss.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields.length).toBe(48);
  while (fields.length) {
    const [held, base, troops, ticks, expectedLoss, expectedTroops] = fields.splice(0, 6) as [
      bigint,
      bigint,
      bigint,
      bigint,
      bigint,
      bigint,
    ];
    const { rows, store } = fixture();
    rows.ArmyProgress![0]!.oaths = Number(held);
    rows.DeepRules![0]!.loss_per_tick = base;
    rows.ExplorerTroops![0]!.troops = { count: troops };
    const source = store.require("ExplorerTroops", { game_id: 7, explorer_id: 11n });
    const now = 360 + Number(ticks) * 60;
    const projected = currentArmy(store, source, now);
    expect(projected.troops.count).toBe(expectedTroops);
    expect(deepArmyLife(store, projected, now)).toMatchObject({
      lossPerTick: expectedLoss,
      ticksToEmpty: Number((expectedTroops + expectedLoss - 1n) / expectedLoss),
    });
    expect(currentArmy(store, projected, now).troops.count).toBe(expectedTroops);
    expect(source.troops.count).toBe(troops);
    rows.ArmyProgress = [];
    expect(() => currentArmy(store, source, now)).toThrow("army progress");
  }
});

it("matches the shared Vitriol and Antidote Deep loss vectors including expiry splits", async () => {
  const { deepLossForArmy } = await import("./army-relics");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/antidote-deep-loss.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields.length).toBe(81);
  while (fields.length) {
    const [held, base, rank, troops, lastTick, expiryTick, endTick, expectedLoss, expectedTroops] = fields.splice(
      0,
      9,
    ) as [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
    expect(deepLossForArmy(Number(held), base, Number(rank))).toBe(expectedLoss);
    const { rows, store } = fixture();
    rows.ArmyProgress![0]!.oaths = Number(held);
    rows.DeepRules![0]!.loss_per_tick = base;
    rows.DeepArmy![0]!.last_tick = lastTick;
    rows.ExplorerTroops![0]!.troops = { count: troops };
    if (rank > 0n) {
      rows.ArmyRelicEffect = [
        { game_id: 7, explorer_id: 11n, kind: "Antidote", rank: Number(rank), expires_at: expiryTick * 60n },
      ];
    }
    const source = store.require("ExplorerTroops", { game_id: 7, explorer_id: 11n });
    const now = Number(endTick) * 60;
    expect(currentArmy(store, source, now).troops.count).toBe(expectedTroops);
  }
});

it("pays buildings by their distance from the Heart", () => {
  expect([0, 1, 2, 3, 4].map((ring) => sitePay({ center: 2, ring: 1 }, ring))).toEqual([2, 1, 1, 1, 1]);
});

describe("unsettled Deep Essence and Labor projection", () => {
  const deepStore = () => {
    const store = new NativeFactStore();
    const put = (key: string, model: string, value: Record<string, unknown> | null) => ({ model, key, value });
    store.applyFacts([
      put("0x1", "SliceRules", {
        ...release.definition.rules,
        game_id: 7,
        mode_rules: 0,
        day_unit_seconds: 100,
        tick_config: { ...release.definition.rules.tick_config, armies_tick_in_seconds: 60 },
      }),
      put("0x1a0", "SettlementRules", {
        game_id: 7,
        registration_start: 1,
        registration_limit: 2,
        spacing: 10,
        mode: "Single",
      }),
      put(
        "0x2",
        "GameRegistry",
        gameRegistryRow({ game_id: 7, start_main_at: "360", scheduled_end_at: "288360", end_at: "288360", seed: "1" }),
      ),
    ] as never);
    store.setSnapshot({ gameId: 7, complete: true, actor: "0x111", timestamp: 600 });
    const facts = [
      put("0x3", "BoardRules", { ...BOARD, game_id: 7 }),
      put("0x4", "DeepRules", {
        game_id: 7,
        ring_spacing: 6,
        growth: [12, 24],
        edge_rings: 1,
        beasts: [0, 1, 2, 3].map((kind) => ({ count: String(10n * RESOURCE_PRECISION_BIGINT), bow: kind % 2 === 1 })),
        loss_per_tick: String(200n * RESOURCE_PRECISION_BIGINT),
        core_per_tick: String(300n * RESOURCE_PRECISION_BIGINT),
        mine_per_tick: String(300n * RESOURCE_PRECISION_BIGINT),
        building_pay: { center: 2, ring: 1 },
        altar_threshold: 1500,
      }),
      put("0x5", "DeepTick", { game_id: 7, paid_tick: 6 }),
      put("0x6", "Structure", {
        game_id: 7,
        entity_id: 1,
        owner: "0x111",
        base: {
          category: StructureType.Realm,
          level: 0,
          created_at: 0,
          troop_max_guard_count: 0,
          troop_max_explorer_count: 3,
          starting_troops_granted: false,
        },
        resources_packed: 0,
        metadata: { realm_id: 1, village_realm: 0, mine_kind: 0, deepest_depth: 0, has_wonder: false, order: 0 },
      }),
      put("0x7", "ResourceWeight", {
        game_id: 7,
        entity_id: 1,
        capacity: String((1n << 128n) - 1n),
        weight: 0,
      }),
      put("0x10a", "TileOccupancy", {
        game_id: 7,
        entity_id: "50",
        col: 5,
        row: 35,
        alt: false,
        category: TileOccupier.DeepSite,
        is_structure: true,
      }),
      put("0x10b", "TileOccupancy", {
        game_id: 7,
        entity_id: "51",
        col: 6,
        row: 35,
        alt: false,
        category: TileOccupier.DeepSite,
        is_structure: true,
      }),
      ...release.definition.resources.resources.map((rule) =>
        put(`0x50${rule.resource_type}`, "ResourceRule", { ...rule, game_id: 7 }),
      ),
    ];
    store.applyFacts(facts as never);
    return { store, put };
  };

  const guardRow = (siteId: number, slot: number, count: bigint) => ({
    game_id: 7,
    structure_id: siteId,
    slot,
    troops: {
      category: "Knight",
      tier: "T1",
      count: String(count),
      stamina: { Inline: { amount: "0", settled_at: 0, remainder: 0 } },
      boosts: {
        incr_damage_dealt_percent_num: 0,
        incr_damage_dealt_end_at: 0,
        decr_damage_gotten_percent_num: 0,
        decr_damage_gotten_end_at: 0,
        incr_stamina_regen_percent_num: 0,
        incr_stamina_regen_seconds_left: 0,
        incr_explore_reward_percent_num: 0,
        incr_explore_reward_end_at: 0,
      },
      battle_cooldown_end: 0,
    },
    destroyed_tick: 0,
    oaths: 0,
  });

  it("projects unsettled Core Essence and Mine Labor ticks, stops when garrisons drain to zero, and ignores other site kinds and resources", () => {
    const { store, put } = deepStore();
    store.applyFacts([
      put("0x10", "DeepSite", {
        game_id: 7,
        entity_id: 50,
        kind: nativeRuleConstants.DEEP_CORE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x11", "GarrisonSlot", { game_id: 7, structure_id: 50, slot: 0, home: 1 }),
      put("0x12", "Guard", guardRow(50, 0, 401n * RESOURCE_PRECISION_BIGINT)),
      put("0x13", "DeepSite", {
        game_id: 7,
        entity_id: 51,
        kind: nativeRuleConstants.DEEP_ALTAR,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x14", "GarrisonSlot", { game_id: 7, structure_id: 51, slot: 0, home: 1 }),
      put("0x15", "Guard", guardRow(51, 0, 1000n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 419)).toBe(0n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 420)).toBe(300n * RESOURCE_PRECISION_BIGINT);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 480)).toBe(600n * RESOURCE_PRECISION_BIGINT);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 540)).toBe(600n * RESOURCE_PRECISION_BIGINT);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Labor, 480)).toBe(0n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Wheat, 480)).toBe(0n);

    store.applyFacts([put("0x12", "Guard", guardRow(50, 0, 200n * RESOURCE_PRECISION_BIGINT))] as never);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 420)).toBe(0n);
  });

  it("cuts off unsettled payouts at day end and at race end, and pays zero before main start", () => {
    const { store, put } = deepStore();
    store.applyFacts([
      put("0x10", "DeepSite", {
        game_id: 7,
        entity_id: 50,
        kind: nativeRuleConstants.DEEP_CORE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x11", "GarrisonSlot", { game_id: 7, structure_id: 50, slot: 0, home: 1 }),
      put("0x12", "Guard", guardRow(50, 0, 5000n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 359)).toBe(0n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 660)).toBe(
      1500n * RESOURCE_PRECISION_BIGINT,
    );
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 900)).toBe(
      1500n * RESOURCE_PRECISION_BIGINT,
    );

    store.applyFacts([
      put("0x20", "RaceResult", { game_id: 7, winner: 1, ended_at: 480, scheduled_end_at: 288360 }),
    ] as never);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 660)).toBe(600n * RESOURCE_PRECISION_BIGINT);
  });

  it("handles two slots held by one realm and exact multi-home remainder splits", () => {
    const { store, put } = deepStore();
    store.applyFacts([
      put("0x4", "DeepRules", {
        game_id: 7,
        ring_spacing: 6,
        growth: [12, 24],
        edge_rings: 1,
        beasts: [0, 1, 2, 3].map((kind) => ({ count: String(10n * RESOURCE_PRECISION_BIGINT), bow: kind % 2 === 1 })),
        loss_per_tick: String(200n * RESOURCE_PRECISION_BIGINT),
        core_per_tick: "10",
        mine_per_tick: "13",
        building_pay: { center: 2, ring: 1 },
        altar_threshold: 1500,
      }),
      put("0x10", "DeepSite", {
        game_id: 7,
        entity_id: 50,
        kind: nativeRuleConstants.DEEP_CORE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x11", "GarrisonSlot", { game_id: 7, structure_id: 50, slot: 0, home: 1 }),
      put("0x12", "Guard", guardRow(50, 0, 400n * RESOURCE_PRECISION_BIGINT)),
      put("0x13", "GarrisonSlot", { game_id: 7, structure_id: 50, slot: 1, home: 1 }),
      put("0x14", "Guard", guardRow(50, 1, 801n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 600)).toBe(40n);

    store.applyFacts([
      put("0x15", "DeepSite", {
        game_id: 7,
        entity_id: 51,
        kind: nativeRuleConstants.DEEP_MINE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x16", "GarrisonSlot", { game_id: 7, structure_id: 51, slot: 0, home: 2 }),
      put("0x17", "Guard", guardRow(51, 0, 500n * RESOURCE_PRECISION_BIGINT)),
      put("0x18", "GarrisonSlot", { game_id: 7, structure_id: 51, slot: 1, home: 1 }),
      put("0x19", "Guard", guardRow(51, 1, 500n * RESOURCE_PRECISION_BIGINT)),
      put("0x1a", "GarrisonSlot", { game_id: 7, structure_id: 51, slot: 2, home: 3 }),
      put("0x1b", "Guard", guardRow(51, 2, 700n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Labor, 420)).toBe(4n);
    expect(projectedDeepResourcePayout(store, 7, 2n, ResourcesIds.Labor, 420)).toBe(3n);
    expect(projectedDeepResourcePayout(store, 7, 3n, ResourcesIds.Labor, 420)).toBe(6n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Labor, 480)).toBe(7n);
    expect(projectedDeepResourcePayout(store, 7, 2n, ResourcesIds.Labor, 480)).toBe(5n);
    expect(projectedDeepResourcePayout(store, 7, 3n, ResourcesIds.Labor, 480)).toBe(14n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Labor, 540)).toBe(7n);
    expect(projectedDeepResourcePayout(store, 7, 2n, ResourcesIds.Labor, 540)).toBe(5n);
    expect(projectedDeepResourcePayout(store, 7, 3n, ResourcesIds.Labor, 540)).toBe(27n);
    expect(projectedDeepResourcePayout(store, 7, 3n, ResourcesIds.Labor, 600)).toBe(27n);
  });

  it("settles with zero jump, caps Labor at storeLimit while leaving Essence uncapped, and notifies ResourceManager subscribers", () => {
    const { store, put } = deepStore();
    const manager = new ResourceManager(store, 1, 7);
    let notifications = 0;
    const stop = manager.subscribe(() => {
      notifications += 1;
    });

    store.applyFacts([
      put("0x30", "ResourceBalance", {
        game_id: 7,
        entity_id: 1,
        resource_type: ResourcesIds.Essence,
        balance: String(1000n * RESOURCE_PRECISION_BIGINT),
      }),
      put("0x31", "ResourceBalance", {
        game_id: 7,
        entity_id: 1,
        resource_type: ResourcesIds.Labor,
        balance: String(SETTLEMENT_LABOR - 200n * RESOURCE_PRECISION_BIGINT),
      }),
      put("0x10", "DeepSite", {
        game_id: 7,
        entity_id: 50,
        kind: nativeRuleConstants.DEEP_CORE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x11", "GarrisonSlot", { game_id: 7, structure_id: 50, slot: 0, home: 1 }),
      put("0x12", "Guard", guardRow(50, 0, 2000n * RESOURCE_PRECISION_BIGINT)),
      put("0x13", "DeepSite", {
        game_id: 7,
        entity_id: 51,
        kind: nativeRuleConstants.DEEP_MINE,
        ring: 0,
        day: 0,
        aspect: 1,
      }),
      put("0x14", "GarrisonSlot", { game_id: 7, structure_id: 51, slot: 0, home: 1 }),
      put("0x15", "Guard", guardRow(51, 0, 2000n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    const beforeSettleEssence = manager.balanceWithProduction(480, ResourcesIds.Essence)!;
    const beforeSettleLabor = manager.balanceWithProduction(480, ResourcesIds.Labor)!;
    expect(beforeSettleEssence.balance).toBe(Number(1600n * RESOURCE_PRECISION_BIGINT));
    expect(beforeSettleLabor.balance).toBe(Number(SETTLEMENT_LABOR));
    expect(beforeSettleLabor.hasReachedMaxCapacity).toBe(true);
    expect(
      store.get("ResourceBalance", { game_id: 7, entity_id: 1, resource_type: ResourcesIds.Essence })?.balance,
    ).toBe(1000n * RESOURCE_PRECISION_BIGINT);

    const beforeNotifies = notifications;
    store.applyFacts([
      put("0x5", "DeepTick", { game_id: 7, paid_tick: 8 }),
      put("0x30", "ResourceBalance", {
        game_id: 7,
        entity_id: 1,
        resource_type: ResourcesIds.Essence,
        balance: String(1600n * RESOURCE_PRECISION_BIGINT),
      }),
      put("0x31", "ResourceBalance", {
        game_id: 7,
        entity_id: 1,
        resource_type: ResourcesIds.Labor,
        balance: String(SETTLEMENT_LABOR),
      }),
      put("0x12", "Guard", guardRow(50, 0, 1600n * RESOURCE_PRECISION_BIGINT)),
      put("0x15", "Guard", guardRow(51, 0, 1600n * RESOURCE_PRECISION_BIGINT)),
    ] as never);

    expect(notifications).toBeGreaterThan(beforeNotifies);
    expect(manager.balanceWithProduction(480, ResourcesIds.Essence)!.balance).toBe(beforeSettleEssence.balance);
    expect(manager.balanceWithProduction(480, ResourcesIds.Labor)!.balance).toBe(beforeSettleLabor.balance);

    const beforeGuardNotify = notifications;
    store.applyFacts([put("0x12", "Guard", guardRow(50, 0, 1400n * RESOURCE_PRECISION_BIGINT))] as never);
    expect(notifications).toBeGreaterThan(beforeGuardNotify);
    stop();
  });

  it("matches projectedDeepResourcePayout on the next tick and stops on drain-to-zero, day-end, or RaceResult", () => {
    const { store, rows } = fixture();
    const amountPerTick = 300n * RESOURCE_PRECISION_BIGINT;
    const loss = 100n * RESOURCE_PRECISION_BIGINT;
    rows.DeepRules = [
      {
        game_id: 7,
        loss_per_tick: loss,
        core_per_tick: amountPerTick,
        mine_per_tick: 0n,
        building_pay: { center: 0, ring: 0 },
        ring_spacing: 6,
        growth: [12, 24],
        edge_rings: 1,
        beasts: [0, 1, 2, 3].map((kind) => ({ count: 0n, bow: kind % 2 === 1 })),
      },
    ];
    rows.DeepTick = [{ game_id: 7, paid_tick: 6n }];
    rows.DeepSite = [{ game_id: 7, entity_id: 50n, kind: nativeRuleConstants.DEEP_CORE, ring: 0, day: 0n, aspect: 1 }];
    rows.GarrisonSlot = [
      { game_id: 7, structure_id: 50n, slot: 0, home: 1n },
      { game_id: 7, structure_id: 50n, slot: 1, home: 2n },
    ];
    rows.Guard = [
      { game_id: 7, structure_id: 50n, slot: 0, oaths: 0, troops: { count: 200n * RESOURCE_PRECISION_BIGINT } },
      { game_id: 7, structure_id: 50n, slot: 1, oaths: 0, troops: { count: 400n * RESOURCE_PRECISION_BIGINT } },
    ];

    const rates = { poison: loss };
    const site = {
      day: 0,
      rates,
      garrisons: [
        { slot: 1, home: 2n, oaths: 0, venom: 0, troops: { count: 400n * RESOURCE_PRECISION_BIGINT } },
        { slot: 0, home: 1n, oaths: 0, venom: 0, troops: { count: 200n * RESOURCE_PRECISION_BIGINT } },
      ],
    };
    const nextTickProjected = projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 420);
    const activePerMin = activeDeepSitePayPerMinute(store, 7, site, 1n, amountPerTick, 360);
    expect(activePerMin).toBe(nextTickProjected);

    const dyingSite = {
      day: 0,
      rates,
      garrisons: [{ slot: 0, home: 1n, oaths: 0, venom: 0, troops: { count: loss } }],
    };
    expect(activeDeepSitePayPerMinute(store, 7, dyingSite, 1n, amountPerTick, 360)).toBe(0n);

    const dayEnd = dayAtIndex(calendar, 0).end;
    expect(activeDeepSitePayPerMinute(store, 7, site, 1n, amountPerTick, dayEnd)).toBe(0n);

    rows.RaceResult = [{ game_id: 7, winner: 1, ended_at: 360n, scheduled_end_at: 999999n }];
    expect(activeDeepSitePayPerMinute(store, 7, site, 1n, amountPerTick, 360)).toBe(0n);
  });

  it("splits Deep payouts after draining each slot at its own rate, including zero loss", () => {
    const { store, rows } = fixture();
    const amount = 300n * RESOURCE_PRECISION_BIGINT;
    const vitriol = oathBit(nativeOathConstants.VITRIOL);
    Object.assign(rows.DeepRules![0]!, { loss_per_tick: 200n * RESOURCE_PRECISION_BIGINT, core_per_tick: amount });
    rows.DeepTick = [{ game_id: 7, paid_tick: 6n }];
    rows.DeepSite = [{ game_id: 7, entity_id: 50n, kind: nativeRuleConstants.DEEP_CORE, ring: 0, day: 0n, aspect: 1 }];
    rows.GarrisonSlot = [
      { game_id: 7, structure_id: 50n, slot: 0, home: 1n },
      { game_id: 7, structure_id: 50n, slot: 1, home: 2n },
    ];
    const garrisons = [
      { slot: 0, home: 1n, oaths: vitriol, venom: 0, troops: { count: 500n * RESOURCE_PRECISION_BIGINT } },
      { slot: 1, home: 2n, oaths: 0, venom: 0, troops: { count: 600n * RESOURCE_PRECISION_BIGINT } },
    ];
    rows.Guard = garrisons.map((guard) => ({ ...guard, game_id: 7, structure_id: 50n }));
    expect(
      activeDeepSitePayPerMinute(
        store,
        7,
        { day: 0, rates: { poison: 200n * RESOURCE_PRECISION_BIGINT }, garrisons },
        1n,
        amount,
        360,
      ),
    ).toBe(amount / 2n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 540)).toBe(630n * RESOURCE_PRECISION_BIGINT);
    expect(projectedDeepResourcePayout(store, 7, 2n, ResourcesIds.Essence, 540)).toBe(270n * RESOURCE_PRECISION_BIGINT);

    rows.DeepRules[0]!.loss_per_tick = 40n * RESOURCE_PRECISION_BIGINT;
    garrisons[0]!.troops.count = RESOURCE_PRECISION_BIGINT;
    garrisons[1]!.troops.count = 41n * RESOURCE_PRECISION_BIGINT;
    expect(
      activeDeepSitePayPerMinute(
        store,
        7,
        { day: 0, rates: { poison: 40n * RESOURCE_PRECISION_BIGINT }, garrisons },
        1n,
        amount,
        360,
      ),
    ).toBe(amount / 2n);
    expect(projectedDeepResourcePayout(store, 7, 1n, ResourcesIds.Essence, 540)).toBe(750n * RESOURCE_PRECISION_BIGINT);
  });
});

it("lets allies garrison only a foundation and an altar before the allied garrisons release, and every site from it", () => {
  const pinnedAt = (release_id: number) => {
    const store = new NativeFactStore();
    store.applyFacts([
      { model: "GameRelease", key: "0x1ab0", value: { game_id: 7, release_id, created_release_id: release_id } },
    ] as never);
    return store;
  };
  const allies = (store: NativeFactStore) => deepSites.map(({ id }) => deepAlliesGarrison(store, 7, id));
  const sharedBefore = ({ family }: { family: string }) => family === "foundation" || family === "altar";
  expect(allies(pinnedAt(nativeReleaseConstants.ALLIED_GARRISONS_RELEASE - 1))).toEqual(deepSites.map(sharedBefore));
  expect(allies(pinnedAt(nativeReleaseConstants.ALLIED_GARRISONS_RELEASE))).toEqual(deepSites.map(() => true));
  expect(deepSites.filter(sharedBefore)).toHaveLength(6);
});
