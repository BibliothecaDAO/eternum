import { configManager, ResourceManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  formatCount,
  FRAGMENT,
  FRAGMENTS,
  RESOURCE_PRECISION,
  ResourcesIds,
  StructureType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RELIC_WORDS, SITE_OATH } from "@/ui/design-system/kit/words";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";
import { ruinRelicState } from "@/ui/features/frontier/relics/ruin-relic-choice";

import { buildStructurePlate } from "./map-plate-model";
import { readPlateReward } from "./plate-reward";

const GAME = 1;

const structureOf = (structureType: StructureType, owner = 0n) => ({
  entityId: 42,
  structureType,
  mineKind: undefined,
  structureName: "",
  level: 0,
  isMine: owner !== 0n,
  isAlly: false,
  hasWonder: false,
  owner: { address: owner, ownerName: "", guildName: "" },
  guardArmies: [],
  incomingTroopArrivals: [],
});

/** A Frontier site's fact, as the game sends it: a guard of 100 troops to start with, cleared or not. */
const site = (store: NativeFactStore, cleared: boolean, category: StructureType, troops: number, row = 1) =>
  store.applyFacts([
    {
      model: "DepthRules",
      key: "0x901",
      value: {
        game_id: GAME,
        depth: 0,
        reveal_percent: 5,
        reveal_cap: 500,
        camp_labor_bps: 6250,
        rift_essence_bps: 15000,
        site_guard_lower: 100,
        site_guard_upper: 100,
        rift_guard_lower: 100,
        rift_guard_upper: 100,
        reveal_site_neighbors: false,
        guard_step: 1,
        chest: { common: 10000, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
        beast_weak_lower: 100,
        beast_weak_upper: 100,
        beast_strong_lower: 200,
        beast_strong_upper: 200,
      },
    },
    {
      model: "ExpeditionSite",
      key: "0x1",
      value: {
        game_id: GAME,
        entity_id: 42,
        category,
        initial_guard_count: String(BigInt(troops) * RESOURCE_PRECISION_BIGINT),
        alt: false,
        col: 1,
        row,
        clear: cleared ? { explorer_id: "1", home_id: "7", reward: null } : null,
      },
    },
  ] as never);

/** The reward a plate says for this structure in this store, read as the structure manager reads it. */
const said = (store: NativeFactStore, structure: ReturnType<typeof structureOf>) =>
  buildStructurePlate({ ...structure, frontier: true }, 0, readPlateReward(store, structure)).reward;

describe("what a plate says taking a camp or a rift gives", () => {
  afterEach(() => {
    setBlockTimestampSource(null);
    vi.restoreAllMocks();
  });

  it.each([
    [StructureType.Camp, "62 Labor", 100],
    [StructureType.Rift, "150 Essence", 100],
    [StructureType.Beasts, "400 Wheat", 100],
    [StructureType.Beasts, SITE_OATH.label, 200],
  ])(
    "says a Frontier site's payout until its cleared fact arrives, then nothing (category %s)",
    (category, payout, troops) => {
      vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
      const { store } = frontierDay();
      site(store, false, category, troops);
      expect(said(store, structureOf(category))).toBe(payout);

      // Cleared and taken: the site stays on the map, but its payout went home once and is not offered again.
      site(store, true, category, troops);
      expect(said(store, structureOf(category, 7n))).toBeUndefined();
    },
  );

  it("omits Oath on depth 3+ Wraiths where clearing does not offer an Oath", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    const { store } = frontierDay();
    const spacing = store.require("SettlementRules", { game_id: GAME }).spacing;
    store.applyFacts([
      {
        model: "DepthRules",
        key: "0x904",
        value: {
          game_id: GAME,
          depth: 3,
          reveal_percent: 5,
          reveal_cap: 500,
          camp_labor_bps: 6250,
          rift_essence_bps: 15000,
          site_guard_lower: 100,
          site_guard_upper: 100,
          rift_guard_lower: 100,
          rift_guard_upper: 100,
          reveal_site_neighbors: false,
          guard_step: 1,
          chest: { common: 10000, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
          beast_weak_lower: 100,
          beast_weak_upper: 100,
          beast_strong_lower: 200,
          beast_strong_upper: 200,
        },
      },
    ] as never);
    site(store, false, StructureType.Beasts, 200, spacing * 3);
    expect(said(store, structureOf(StructureType.Beasts))).toBeUndefined();
  });

  it("says a Ruin's ranked relic or fragment cache from ruinRelicState until cleared", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    const { store } = frontierDay();
    site(store, false, StructureType.Ruin, 100);
    const ruinRow = () => store.require("ExpeditionSite", { game_id: GAME, entity_id: 42 });
    expect(said(store, structureOf(StructureType.Ruin))).toBeUndefined();

    store.applyFacts([
      { model: "RuinRelic", key: "0x910", value: { game_id: GAME, entity_id: 42, kind: "Antidote", rank: 2 } },
    ] as never);
    expect(said(store, structureOf(StructureType.Ruin))).toEqual(relicRankedName({ kind: "Antidote", rank: 2 }));

    store.applyFacts([
      { model: "RuinRelic", key: "0x910", value: { game_id: GAME, entity_id: 42, kind: "Blade", rank: 4 } },
    ] as never);
    expect(said(store, structureOf(StructureType.Ruin))).toEqual(relicRankedName({ kind: "Blade", rank: 4 }));

    store.applyFacts([
      { model: "RuinRelic", key: "0x910", value: { game_id: GAME, entity_id: 42, kind: "Blade", rank: 6 } },
    ] as never);
    expect(() => said(store, structureOf(StructureType.Ruin))).toThrow();

    store.applyFacts([
      { model: "RuinRelic", key: "0x910", value: { game_id: GAME, entity_id: 42, kind: "Blade", rank: 4 } },
    ] as never);
    site(store, true, StructureType.Ruin, 100);
    expect(said(store, structureOf(StructureType.Ruin, 7n))).toBeUndefined();

    site(store, false, StructureType.Ruin, 100);
    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "120" } },
    ] as never);
    expect(ruinRelicState(store, ruinRow(), null, 0)).toEqual({ kind: "cache", fragments: 120 });
    expect(said(store, structureOf(StructureType.Ruin))).toBe(formatCount(120, FRAGMENT, FRAGMENTS));

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "1" } },
    ] as never);
    expect(RELIC_WORDS.cache(1)).toContain(formatCount(1, FRAGMENT, FRAGMENTS));
    expect(said(store, structureOf(StructureType.Ruin))).toBe(formatCount(1, FRAGMENT, FRAGMENTS));

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "0" } },
    ] as never);
    expect(ruinRelicState(store, ruinRow(), null, 0)).toEqual({ kind: "none" });
    expect(said(store, structureOf(StructureType.Ruin))).toBeUndefined();

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "120" } },
    ] as never);
    site(store, true, StructureType.Ruin, 100);
    expect(said(store, structureOf(StructureType.Ruin, 7n))).toBeUndefined();
  });

  it("says what a Blitz camp or Essence Rift holds: a camp's Labor, a rift's Essence; nothing else holds", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    vi.spyOn(configManager, "isFrontier").mockReturnValue(false);
    setBlockTimestampSource(() => 1_000);
    const held = vi
      .spyOn(ResourceManager.prototype, "balanceWithProduction")
      .mockImplementation(
        (_tick, resource) =>
          ({ balance: (resource === ResourcesIds.Labor ? 640 : 1_200) * RESOURCE_PRECISION }) as never,
      );
    const store = new NativeFactStore();
    expect(said(store, structureOf(StructureType.Camp))).toBe("640 Labor");
    expect(said(store, { ...structureOf(StructureType.Mine), mineKind: 1 as never })).toBe("1,200 Essence");
    expect(said(store, structureOf(StructureType.Village))).toBeUndefined();
    expect(held).toHaveBeenCalledTimes(2);
  });
});
