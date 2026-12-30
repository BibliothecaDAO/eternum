import { RESOURCE_PRECISION_BIGINT, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { nativeResearchConstants as research } from "../../../../contracts/l3/world-native/schema/balance.gen";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";
import { NativeFactStore } from "../client/native-fact-store";
import { gameRegistryRow } from "../test-support/game-registry";
import {
  buildingTypeTier,
  doctrineTroopCode,
  doctrineTroopOf,
  nextResearchLevel,
  oathSlotsAt,
  reachableDepth,
  readResearchRow,
  RESEARCH_ROWS,
  researchLevel,
} from "./realm-research";

const REALM = { game_id: 7, structure_id: 9 };

function levelStore(levels: Partial<Record<number, number>>) {
  const known = (row: number) => ({ known: { ...REALM, row, level: levels[row] ?? 0 } });
  return { requireOrAbsent: (_model: string, key: { row: number }) => known(key.row) } as never;
}
const unknownStore = { requireOrAbsent: () => ({ unknown: "the realm is not known yet" }) } as never;

function rulesStore() {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 7, complete: true, actor: null, timestamp: 100 });
  store.applyFacts([
    { model: "GameRegistry", key: "0x1", value: { ...gameRegistryRow(), game_id: 7 } },
    { model: "SliceRules", key: "0x2", value: { ...release.definition.rules, game_id: 7, mode_rules: 0 } },
    { model: "ResearchRules", key: "0x3", value: { ...release.definition.structures.research_rules.Some, game_id: 7 } },
  ]);
  return store;
}

const row = (id: number) => readResearchRow(rulesStore(), 7, id)!;
const prices = (id: number, levels: number) =>
  Array.from({ length: levels }, (_, index) => Number(row(id).essence(index + 1) / RESOURCE_PRECISION_BIGINT));

describe("a realm's research levels", () => {
  it("reads each row's own level and keeps an unknown realm unknown", () => {
    const store = levelStore({ [research.FIELDS_RESEARCH]: 6 });
    expect(researchLevel(store, 7, 9, research.FIELDS_RESEARCH)).toBe(6);
    expect(researchLevel(store, 7, 9, research.TOOLS_RESEARCH)).toBe(0);
    expect(researchLevel(unknownStore, 7, 9, research.FIELDS_RESEARCH)).toBeUndefined();
  });

  it("opens the Deep at Spire lore alone", () => {
    const depthAt = (lore: number) => reachableDepth(levelStore({ [research.LORE_RESEARCH]: lore }), 7, 9);
    expect([0, 1, 2, 3].map(depthAt)).toEqual([0, 0, 0, 3]);
    expect(reachableDepth(unknownStore, 7, 9)).toBeUndefined();
  });

  it("shows a building at its research's level, from the first model to the fifth", () => {
    const farmAt = (level: number) =>
      buildingTypeTier(levelStore({ [research.FIELDS_RESEARCH]: level }), 7, 9, research.FARM);
    expect([0, 1, 2, 5, 6, 40].map(farmAt)).toEqual([1, 1, 2, 5, 5, 5]);
    const conscription = levelStore({ [research.CONSCRIPTION_RESEARCH]: 4 });
    for (const category of [research.BARRACKS, research.RANGE, research.SCOUTS_LODGE])
      expect(buildingTypeTier(conscription, 7, 9, category)).toBe(4);
    expect(buildingTypeTier(conscription, 7, 9, research.STOREROOM)).toBe(1);
  });
});

describe("the release's research rows", () => {
  it("raises a laddered row by the building growth rule, with no last level", () => {
    expect(prices(research.FIELDS_RESEARCH, 7)).toEqual([1_000, 2_000, 5_000, 10_000, 17_000, 26_000, 37_000]);
    expect(prices(research.CONSCRIPTION_RESEARCH, 3)).toEqual([2_000, 4_000, 10_000]);
    expect(prices(research.STAMINA_RESEARCH, 2)).toEqual([8_000, 16_000]);
    expect(row(research.FIELDS_RESEARCH).lastLevel).toBeUndefined();
    expect(nextResearchLevel(row(research.FIELDS_RESEARCH), 40)).toBe(41);
  });

  it("opens each lore and each Oath slot a castle later, at that castle's first price", () => {
    const lore = row(research.LORE_RESEARCH);
    expect([1, 2, 3].map(lore.opensAt)).toEqual([0, 1, 2]);
    expect(prices(research.LORE_RESEARCH, 3)).toEqual([1_000, 2_000, 4_000]);
    const oaths = row(research.OATH_SLOTS_RESEARCH);
    expect([1, 2].map(oaths.opensAt)).toEqual([1, 2]);
    expect(prices(research.OATH_SLOTS_RESEARCH, 2)).toEqual([2_000, 4_000]);
  });

  it("completes Oath slots at three slots and Rations at level 19", () => {
    expect(nextResearchLevel(row(research.OATH_SLOTS_RESEARCH), 1)).toBe(2);
    expect(nextResearchLevel(row(research.OATH_SLOTS_RESEARCH), 2)).toBeUndefined();
    expect([0, 1, 2].map(oathSlotsAt)).toEqual([1, 2, 3]);
    expect(nextResearchLevel(row(research.RATIONS_RESEARCH), 18)).toBe(19);
    expect(nextResearchLevel(row(research.RATIONS_RESEARCH), 19)).toBeUndefined();
  });

  it("holds a rule for every row, and none before the rules arrive", () => {
    for (const id of RESEARCH_ROWS) expect(row(id).row).toBe(id);
    expect(RESEARCH_ROWS).toHaveLength(release.definition.structures.research_rules.Some.rows.length);
    expect(readResearchRow(new NativeFactStore(), 7, research.FIELDS_RESEARCH)).toBeUndefined();
  });
});

it.each([
  [null, 0],
  [TroopType.Knight, research.DOCTRINE_KNIGHTS],
  [TroopType.Archer, research.DOCTRINE_ARCHERS],
  [TroopType.Paladin, research.DOCTRINE_SCOUTS],
])("sends and reads back Training focus's %s as %s", (troop, code) => {
  expect(doctrineTroopCode(troop)).toBe(code);
  expect(doctrineTroopOf(levelStore({ [research.DOCTRINE_KIND]: code }), 7, 9)).toBe(troop);
});
