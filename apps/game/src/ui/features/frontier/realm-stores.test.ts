import { dayAtIndex, getBalance, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION, ResourcesIds, TileOccupier, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { afterEach, describe, expect, it } from "vitest";

import { frontierDay } from "./deploy/deploy-fixture";
import { readRealmStore } from "./realm-stores";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";

const SETTLEMENT_LABOR_STORE = release.definition.structures.board.Some.settlement_resource_cap;

afterEach(() => setBlockTimestampSource(null));

describe("the realm's stores", () => {
  it("reads troops against the store's limit, amber at the limit", () => {
    const { store, row } = frontierDay();
    const rules = readExpeditionRules(store, 1)!;
    const clock = { now: 350, tick: 3 };
    const troops = readRealmStore(store, row, rules, "troops", clock);
    expect(troops.amount).toBe(420);
    const limit = store.require("BoardRules", { game_id: 1 }).settlement_resource_cap;
    expect(troops.limit).toBe(limit);
    expect(troops.tone).toBe("calm");
    expect(readRealmStore(store, row, rules, "essence", clock).limit).toBeUndefined();

    store.applyFacts([
      {
        model: "ResourceBalance",
        key: "0x8",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: 26,
          balance: String(BigInt(limit) * RESOURCE_PRECISION_BIGINT),
        },
      },
    ] as never);
    const full = readRealmStore(store, row, rules, "troops", clock);
    expect(full).toMatchObject({ amount: limit, fullIn: 0, tone: "amber" });
  });

  it("says when the castle alone makes the labor, and never for a store the castle does not fill", () => {
    const { store, row } = frontierDay();
    const rules = readExpeditionRules(store, 1)!;
    const castleOnly = (kind: "labor" | "wheat") => readRealmStore(store, row, rules, kind, { now: 350 }).castleOnly;
    expect([castleOnly("labor"), castleOnly("wheat")]).toEqual([true, false]);
  });

  it("counts the three troop kinds together against their one limit", () => {
    const { store, row } = frontierDay();
    const rules = readExpeditionRules(store, 1)!;
    const clock = { now: 350 };
    const limit = readRealmStore(store, row, rules, "troops", clock).limit!;
    const hold = (resource: ResourcesIds, amount: number, perSecond = 0) => {
      const keys = { game_id: 1, entity_id: 7, resource_type: resource };
      store.applyFacts([
        {
          model: "ResourceBalance",
          key: store.wireKeyOf("ResourceBalance", keys) ?? `0x7b${resource}`,
          value: { ...keys, balance: String(amount * RESOURCE_PRECISION) },
        },
        {
          model: "ResourceProduction",
          key: store.wireKeyOf("ResourceProduction", keys) ?? `0x7c${resource}`,
          value: {
            ...keys,
            building_count: perSecond > 0 ? 1 : 0,
            production_rate: String(BigInt(perSecond) * RESOURCE_PRECISION_BIGINT),
            output_amount_left: "0xffffffffffffffffffffffffffffffff",
            last_settled_at: clock.now,
            remainder: 0,
          },
        },
      ] as never);
    };
    const read = (kind: "troops" | "archers" | "scouts", now = clock.now) =>
      readRealmStore(store, row, rules, kind, { now });

    hold(ResourcesIds.Knight, 1.5);
    hold(ResourcesIds.Archer, 2.5);
    hold(ResourcesIds.Paladin, 0);
    expect(read("troops").filled).toBe(4);

    hold(ResourcesIds.Knight, limit * 0.5, 2);
    hold(ResourcesIds.Archer, limit * 0.35, 1);
    hold(ResourcesIds.Paladin, 0);
    const room = limit * 0.15;
    for (const kind of ["troops", "archers", "scouts"] as const)
      expect(read(kind)).toMatchObject({ limit, filled: limit - room, fullIn: room / 3, tone: "amber" });

    const later = clock.now + room;
    expect(read("troops", later)).toMatchObject({ amount: limit * 0.5 + (room * 2) / 3, fullIn: 0, tone: "amber" });
    expect(read("archers", later)).toMatchObject({ amount: limit * 0.35 + room / 3, fullIn: 0, tone: "amber" });
    expect(read("scouts", later)).toMatchObject({ amount: 0, fullIn: 0, tone: "amber" });
  });

  it("raises a held Essence Core's home Essence and Labor mine's home Labor each tick without a command and caps Labor at its store limit", () => {
    const { store, row } = frontierDay();
    const rules = readExpeditionRules(store, 1)!;
    const tick = Number(store.require("SliceRules", { game_id: 1 }).tick_config.armies_tick_in_seconds);
    const guardAt = (siteId: number, slot: number, count: bigint) => ({
      game_id: 1,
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

    store.applyFacts([
      {
        model: "DeepRules",
        key: "0xdee0",
        value: {
          game_id: 1,
          ring_spacing: 6,
          growth: [100, 200],
          edge_rings: 1,
          beasts: [0, 1, 2, 3].map((kind) => ({ count: String(10n * RESOURCE_PRECISION_BIGINT), bow: kind % 2 === 1 })),
          loss_per_tick: String(200n * RESOURCE_PRECISION_BIGINT),
          core_per_tick: String(300n * RESOURCE_PRECISION_BIGINT),
          mine_per_tick: String(300n * RESOURCE_PRECISION_BIGINT),
          building_pay: { center: 2, ring: 1 },
          altar_threshold: 1500,
        },
      },
      { model: "DeepTick", key: "0xdee1", value: { game_id: 1, paid_tick: 1 } },
      {
        model: "ResourceBalance",
        key: "0xdee2",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Essence,
          balance: String(100n * RESOURCE_PRECISION_BIGINT),
        },
      },
      {
        model: "ResourceBalance",
        key: "0xdee3",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Labor,
          balance: String(BigInt(SETTLEMENT_LABOR_STORE - 200) * RESOURCE_PRECISION_BIGINT),
        },
      },
      {
        model: "TileOccupancy",
        key: "0xdeea",
        value: {
          game_id: 1,
          entity_id: "800",
          col: 5,
          row: 35,
          alt: false,
          category: TileOccupier.DeepSite,
          is_structure: true,
        },
      },
      {
        model: "TileOccupancy",
        key: "0xdeeb",
        value: {
          game_id: 1,
          entity_id: "801",
          col: 6,
          row: 35,
          alt: false,
          category: TileOccupier.DeepSite,
          is_structure: true,
        },
      },
      {
        model: "DeepSite",
        key: "0xdee4",
        value: { game_id: 1, entity_id: 800, kind: nativeRuleConstants.DEEP_CORE, ring: 0, day: 0, aspect: 1 },
      },
      {
        model: "DeepSite",
        key: "0xdee5",
        value: { game_id: 1, entity_id: 801, kind: nativeRuleConstants.DEEP_MINE, ring: 0, day: 0, aspect: 1 },
      },
    ] as never);

    expect(readRealmStore(store, row, rules, "essence", { now: 3 * tick }).amount).toBe(100);
    expect(readRealmStore(store, row, rules, "labor", { now: 3 * tick }).amount).toBe(SETTLEMENT_LABOR_STORE - 200);

    store.applyFacts([
      { model: "GarrisonSlot", key: "0xdee6", value: { game_id: 1, structure_id: 800, slot: 0, home: 7 } },
      { model: "Guard", key: "0xdee7", value: guardAt(800, 0, 2000n * RESOURCE_PRECISION_BIGINT) },
      { model: "GarrisonSlot", key: "0xdee8", value: { game_id: 1, structure_id: 801, slot: 0, home: 7 } },
      { model: "Guard", key: "0xdee9", value: guardAt(801, 0, 2000n * RESOURCE_PRECISION_BIGINT) },
    ] as never);

    expect(readRealmStore(store, row, rules, "essence", { now: 2 * tick - 1 }).amount).toBe(100);
    expect(readRealmStore(store, row, rules, "essence", { now: 2 * tick }).amount).toBe(400);
    expect(readRealmStore(store, row, rules, "essence", { now: 3 * tick }).amount).toBe(700);
    expect(
      Math.floor((getBalance(7, ResourcesIds.Essence, 3 * tick, store, 1).balance ?? 0) / RESOURCE_PRECISION),
    ).toBe(700);

    const laborAtTick2 = readRealmStore(store, row, rules, "labor", { now: 2 * tick });
    expect(laborAtTick2).toMatchObject({
      amount: SETTLEMENT_LABOR_STORE,
      limit: SETTLEMENT_LABOR_STORE,
      fullIn: 0,
      tone: "amber",
    });

    store.applyFacts([
      { model: "DeepTick", key: "0xdee1", value: { game_id: 1, paid_tick: 2 } },
      {
        model: "ResourceBalance",
        key: "0xdee2",
        value: {
          game_id: 1,
          entity_id: 7,
          resource_type: ResourcesIds.Essence,
          balance: String(400n * RESOURCE_PRECISION_BIGINT),
        },
      },
      { model: "Guard", key: "0xdee7", value: guardAt(800, 0, 1800n * RESOURCE_PRECISION_BIGINT) },
    ] as never);

    expect(readRealmStore(store, row, rules, "essence", { now: 2 * tick }).amount).toBe(400);
    expect(readRealmStore(store, row, rules, "essence", { now: 3 * tick }).amount).toBe(700);
    const dayEnd = Math.floor(dayAtIndex(rules, 0).end / tick) * tick;
    expect(readRealmStore(store, row, rules, "essence", { now: dayEnd + tick }).amount).toBe(
      readRealmStore(store, row, rules, "essence", { now: dayEnd }).amount,
    );
  });

  it("keeps a filling store calm below 80% even within an hour of full, amber at 80%+ and when full", () => {
    const { store, row } = frontierDay();
    const rules = readExpeditionRules(store, 1)!;
    const clock = { now: 350 };
    const setWheat = (amount: bigint, ratePerSecond: bigint) => {
      store.applyFacts([
        {
          model: "ResourceBalance",
          key: "0xc",
          value: {
            game_id: 1,
            entity_id: 7,
            resource_type: ResourcesIds.Wheat,
            balance: String(amount * RESOURCE_PRECISION_BIGINT),
          },
        },
        {
          model: "ResourceProduction",
          key: "0xc1",
          value: {
            game_id: 1,
            entity_id: 7,
            resource_type: ResourcesIds.Wheat,
            building_count: ratePerSecond > 0n ? 5 : 0,
            production_rate: String(ratePerSecond * RESOURCE_PRECISION_BIGINT),
            output_amount_left: "0",
            last_settled_at: clock.now,
            remainder: 0,
          },
        },
      ] as never);
    };

    const limit = readRealmStore(store, row, rules, "wheat", clock).limit!;
    const thirtySixPercent = BigInt(Math.round(limit * 0.36));
    const seventyNinePercent = BigInt(Math.floor(limit * 0.79));
    const eightyPercent = BigInt(Math.ceil(limit * 0.8));
    const ninetyPercent = BigInt(Math.ceil(limit * 0.9));

    setWheat(thirtySixPercent, BigInt(Math.ceil((limit * 0.64) / 3_000)));
    const fillingMid = readRealmStore(store, row, rules, "wheat", clock);
    expect(fillingMid.fullIn).toBeGreaterThan(0);
    expect(fillingMid.fullIn).toBeLessThan(3_600);
    expect(fillingMid.tone).toBe("calm");

    setWheat(seventyNinePercent, 2n);
    expect(readRealmStore(store, row, rules, "wheat", clock).tone).toBe("calm");

    setWheat(eightyPercent, 2n);
    const fillingNearCap = readRealmStore(store, row, rules, "wheat", clock);
    expect(fillingNearCap.fullIn).toBeGreaterThan(0);
    expect(fillingNearCap.tone).toBe("amber");

    setWheat(ninetyPercent, 0n);
    const pausedNearCap = readRealmStore(store, row, rules, "wheat", clock);
    expect(pausedNearCap.fullIn).toBeUndefined();
    expect(pausedNearCap.tone).toBe("calm");

    setWheat(BigInt(limit), 2n);
    const capped = readRealmStore(store, row, rules, "wheat", clock);
    expect(capped).toMatchObject({ amount: limit, fullIn: 0, tone: "amber" });
  });
});
