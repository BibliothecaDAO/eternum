import { configManager } from "@bibliothecadao/eternum";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { StructureType, TroopType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { depthRulesFact } from "@/ui/features/frontier/sites/depth-rules-fixture";
import { words } from "@/ui/design-system/kit/words";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";
import { relicRankedName } from "@/ui/features/frontier/relics/relic-catalog";
import { ruinRelicState } from "@/ui/features/frontier/relics/ruin-relic-choice";

import rowFixture from "../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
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

const site = (
  store: NativeFactStore,
  cleared: boolean,
  category: StructureType,
  guard: TroopType = TroopType.Knight,
  row = 1,
) =>
  store.applyFacts([
    depthRulesFact(0),
    {
      model: "ExpeditionSite",
      key: "0x1",
      value: {
        game_id: GAME,
        entity_id: 42,
        category,
        initial_guard_count: String(1_000n * RESOURCE_PRECISION_BIGINT),
        alt: false,
        col: 1,
        row,
        clear: cleared ? { explorer_id: "1", home_id: "7", reward: null } : null,
      },
    },
    {
      model: "Guard",
      key: "0x2",
      value: {
        game_id: GAME,
        structure_id: 42,
        slot: 0,
        troops: { ...rowFixture.expected.value.troops, category: guard },
        destroyed_tick: 0,
        oaths: 0,
      },
    },
  ] as never);

/** The reward a plate says for this structure in this store, read as the structure manager reads it. */
const said = (store: NativeFactStore, structure: ReturnType<typeof structureOf>) =>
  buildStructurePlate({ ...structure, frontier: true }, 0, readPlateReward(store, structure)).reward;

describe("what a plate says taking a camp or a rift gives", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [StructureType.Camp, "700 Labor", TroopType.Knight],
    [StructureType.Rift, "1,500 Essence", TroopType.Archer],
    [StructureType.Beasts, "4,000 Wheat", TroopType.Knight],
    [StructureType.Beasts, words.siteOath.label, TroopType.Archer],
  ])(
    "says a Frontier site's payout until its cleared fact arrives, then nothing (category %s)",
    (category, payout, guard) => {
      vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
      const { store } = frontierDay();
      site(store, false, category, guard);
      expect(said(store, structureOf(category))).toBe(payout);

      site(store, true, category, guard);
      expect(said(store, structureOf(category, 7n))).toBeUndefined();
    },
  );

  it("says nothing of a roaming beast until its guard arrives, then the beast's own reward", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    const { store } = frontierDay();
    site(store, false, StructureType.Beasts, TroopType.Archer);
    store.applyFacts([{ model: "Guard", key: "0x2", value: null }]);
    expect(said(store, structureOf(StructureType.Beasts))).toBeUndefined();
    site(store, false, StructureType.Beasts, TroopType.Archer);
    expect(said(store, structureOf(StructureType.Beasts))).toBe(words.siteOath.label);
  });

  it("offers no Oath from a band on the fourth layer", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    const { store } = frontierDay();
    const spacing = store.require("SettlementRules", { game_id: GAME }).spacing;
    site(store, false, StructureType.Beasts, TroopType.Archer, spacing * 3);
    expect(said(store, structureOf(StructureType.Beasts))).toBeUndefined();
  });

  it("says a Ruin's ranked relic or Glory cache from ruinRelicState until cleared", () => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(GAME);
    const { store } = frontierDay();
    site(store, false, StructureType.Ruin);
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
    site(store, true, StructureType.Ruin);
    expect(said(store, structureOf(StructureType.Ruin, 7n))).toBeUndefined();

    site(store, false, StructureType.Ruin);
    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "120" } },
    ] as never);
    expect(ruinRelicState(store, ruinRow(), null, 0)).toEqual({ kind: "cache", glory: 120 });
    expect(said(store, structureOf(StructureType.Ruin))).toBe(words.relic.cacheGlory(120));

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "1" } },
    ] as never);
    expect(words.relic.cache(1)).toContain(words.relic.cacheGlory(1));
    expect(said(store, structureOf(StructureType.Ruin))).toBe(words.relic.cacheGlory(1));

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "0" } },
    ] as never);
    expect(ruinRelicState(store, ruinRow(), null, 0)).toEqual({ kind: "none" });
    expect(said(store, structureOf(StructureType.Ruin))).toBeUndefined();

    store.applyFacts([
      { model: "RuinCache", key: "0x911", value: { game_id: GAME, entity_id: 42, fragments: "120" } },
    ] as never);
    site(store, true, StructureType.Ruin);
    expect(said(store, structureOf(StructureType.Ruin, 7n))).toBeUndefined();
  });
});
