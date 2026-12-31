import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { oathSlotsAt, RESEARCH_ROWS } from "@bibliothecadao/eternum";
import { researchStamina } from "@bibliothecadao/eternum/troop-stamina";
import { nativeResearchConstants as research, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { describe, expect, it } from "vitest";

import { COMPLETE_ROWS_REALM, EARLY_REALM, MID_REALM } from "./progression-fixture";
import {
  canResearchNow,
  firstMissing,
  needLine,
  readResearchLinks,
  readResearchTree,
  researchEffectLine,
  researchEraForLevel,
  type RealmResearchFacts,
} from "./research-tree";
import { words } from "@/ui/design-system/kit/words";
import { formatPercent, formatFigure, formatToTheTenth, rankName, RealmLevels } from "@bibliothecadao/types";

const node = (realm: RealmResearchFacts, key: string) => readResearchTree(realm).find((item) => item.key === key)!;
const rowNode = (realm: RealmResearchFacts, row: number) => node(realm, `row-${row}`);
const why = (realm: RealmResearchFacts, key: string) => {
  const missing = firstMissing(node(realm, key));
  return missing && needLine(missing);
};
const at = (realm: RealmResearchFacts, row: number, level: number): RealmResearchFacts => ({
  ...realm,
  level: (each) => (each === row ? level : realm.level(each)),
});
const outputPercent = (realm: RealmResearchFacts, level: number) =>
  `${100 + (level * realm.board.outputStepBps) / 100}%`;
const troopsPerMinute = (realm: RealmResearchFacts, level: number) =>
  formatToTheTenth((realm.board.troopsPerMinute * (10_000 + level * realm.board.outputStepBps)) / 10_000);

describe("the castle's tree as the contract rules it", () => {
  it.each([
    [research.PACK_LOAD_RESEARCH, 4000, "+40%", "+50%"],
    [research.ARCHITECTURE_RESEARCH, 4000, "+20%", "+25%"],
    [research.TROOP_CAPACITY_RESEARCH, 8000, "0%", "+10%"],
  ] as const)("shows the initial price and change for storage or support row %i", (row, essence, now, next) => {
    expect(rowNode(EARLY_REALM, row)).toMatchObject({ essence, figure: { now, next } });
    expect(rowNode(at(EARLY_REALM, row, 1), row).figure.now).toBe(next);
  });

  it("shows a change of troops a minute at every level of Conscription, a part of a troop included", () => {
    const row = research.CONSCRIPTION_RESEARCH;
    const shown = Array.from({ length: 40 }, (_, level) => rowNode(at(MID_REALM, row, level), row).figure.now);
    expect(new Set(shown).size).toBe(40);
  });

  it("locks a row by its castle alone, and holds an open one short of Essence", () => {
    expect(readResearchTree(EARLY_REALM).map(({ key, state }) => [key, state])).toEqual([
      [`row-${research.FIELDS_RESEARCH}`, "short"],
      [`row-${research.TOOLS_RESEARCH}`, "short"],
      [`row-${research.CONSCRIPTION_RESEARCH}`, "locked"],
      ["well", "short"],
      ["shrine", "locked"],
      ["spire", "locked"],
      [`row-${research.OATH_SLOTS_RESEARCH}`, "locked"],
      [`row-${research.STAMINA_RESEARCH}`, "locked"],
      [`row-${research.RATIONS_RESEARCH}`, "locked"],
      [`row-${research.DOCTRINE_RESEARCH}`, "locked"],
      [`row-${research.HOMECOMING_RESEARCH}`, "locked"],
      [`row-${research.PACK_LOAD_RESEARCH}`, "locked"],
      [`row-${research.ARCHITECTURE_RESEARCH}`, "locked"],
      [`row-${research.TROOP_CAPACITY_RESEARCH}`, "locked"],
    ]);
    const { needsLevel, needsEssence, needsFirst, loreNames } = words.researchTree;
    expect(why(EARLY_REALM, `row-${research.FIELDS_RESEARCH}`)).toBe(needsEssence("1,000"));
    expect(why(EARLY_REALM, `row-${research.CONSCRIPTION_RESEARCH}`)).toBe(needsLevel(rankName(RealmLevels.City)));
    expect(why(EARLY_REALM, `row-${research.OATH_SLOTS_RESEARCH}`)).toBe(needsLevel(rankName(RealmLevels.City)));
    expect(why(EARLY_REALM, `row-${research.STAMINA_RESEARCH}`)).toBe(needsLevel(rankName(RealmLevels.Empire)));
    expect(why(EARLY_REALM, `row-${research.RATIONS_RESEARCH}`)).toBe(needsLevel(rankName(RealmLevels.Empire)));
    expect(why(EARLY_REALM, "shrine")).toBe(needsFirst(loreNames.well));
    expect(why(EARLY_REALM, "spire")).toBe(needsFirst(loreNames.shrine));
    expect(why(at(EARLY_REALM, research.LORE_RESEARCH, 1), "shrine")).toBe(needsLevel(rankName(RealmLevels.City)));
    expect(why(MID_REALM, "spire")).toBe(needsLevel(rankName(RealmLevels.Kingdom)));
    expect(canResearchNow(readResearchTree(EARLY_REALM))).toBe(false);
    expect(canResearchNow(readResearchTree(MID_REALM))).toBe(true);
  });

  it("holds every row the contract names", () => {
    const rows = new Set(readResearchTree(EARLY_REALM).map(({ row }) => row));
    expect([...rows].sort((a, b) => a - b)).toEqual([...RESEARCH_ROWS].sort((a, b) => a - b));
  });

  it("shows Fields at level 6 with the seventh level at 37,000 Essence and nothing else to pay", () => {
    const fields = rowNode(COMPLETE_ROWS_REALM, research.FIELDS_RESEARCH);
    expect([fields.level, fields.nextLevel, fields.essence, fields.state]).toEqual([6, 7, 37_000, "ready"]);
    expect(fields.needs).toEqual([{ kind: "essence", met: true, have: 100_000, need: 37_000 }]);
    expect([fields.figure.now, fields.figure.next]).toEqual([
      outputPercent(COMPLETE_ROWS_REALM, 6),
      outputPercent(COMPLETE_ROWS_REALM, 7),
    ]);
  });

  it("finishes Rations at 19 and the Oath slots at 2, and never Fields", () => {
    const rations = rowNode(COMPLETE_ROWS_REALM, research.RATIONS_RESEARCH);
    const slots = rowNode(COMPLETE_ROWS_REALM, research.OATH_SLOTS_RESEARCH);
    for (const done of [rations, slots])
      expect([done.state, done.nextLevel, done.essence, done.needs]).toEqual(["done", undefined, undefined, []]);
    expect([rations.level, slots.level]).toEqual([19, 2]);
    expect(rations.gives.now).toBe(words.researchTree.effects.rations("0.1"));
    expect(slots.gives.now).toBe(words.researchTree.oathSlots(3));
    const far = rowNode(at(COMPLETE_ROWS_REALM, research.FIELDS_RESEARCH, 40), research.FIELDS_RESEARCH);
    expect([far.nextLevel, far.state]).toEqual([41, "short"]);
  });
});

it("says what each row's next level changes", () => {
  const realm = at(COMPLETE_ROWS_REALM, research.RATIONS_RESEARCH, 3);
  const { step, less, effects } = words.researchTree;
  expect(researchEffectLine(rowNode(realm, research.CONSCRIPTION_RESEARCH))).toBe(
    step(effects.troops(troopsPerMinute(realm, 4)), effects.troops(troopsPerMinute(realm, 5))),
  );
  const wheat = (level: number) =>
    effects.rations(formatFigure(realm.board.wheatPerTroop - level * realm.board.rationStep));
  expect(researchEffectLine(rowNode(realm, research.RATIONS_RESEARCH))).toBe(`${step(wheat(3), wheat(4))} ${less}`);
  const bar = (level: number) => effects.stamina(formatFigure(realm.board.staminaBar + researchStamina(level)));
  expect(researchEffectLine(rowNode(realm, research.STAMINA_RESEARCH))).toBe(step(bar(6), bar(7)));
});

it("reads one Oath slots row for every troop, a slot a level up to three", () => {
  for (const level of [0, 1, 2]) {
    const slots = rowNode(
      at({ ...MID_REALM, castleLevel: RealmLevels.Kingdom }, research.OATH_SLOTS_RESEARCH, level),
      research.OATH_SLOTS_RESEARCH,
    );
    expect([slots.level, slots.lastLevel]).toEqual([level, 2]);
    expect(slots.gives.now).toBe(words.researchTree.oathSlots(oathSlotsAt(level)));
    expect(slots.gives.next).toBe(level === 2 ? undefined : words.researchTree.oathSlots(oathSlotsAt(level + 1)));
    expect(slots.essence).toBe([2_000, 4_000, undefined][level]);
  }
});

it("opens the second Oath slot level at a Kingdom", () => {
  expect(why(at(MID_REALM, research.OATH_SLOTS_RESEARCH, 1), `row-${research.OATH_SLOTS_RESEARCH}`)).toBe(
    words.researchTree.needsLevel(rankName(RealmLevels.Kingdom)),
  );
});

it("says what each lore finds", () => {
  const wellPercent = formatPercent(nativeRuleConstants.WELL_REFILL_PERCENT / 100);
  const { loreEffects, loreDescriptions } = words.researchTree;
  expect(researchEffectLine(node(EARLY_REALM, "well"))).toBe(loreEffects.well(wellPercent));
  expect(researchEffectLine(node(EARLY_REALM, "shrine"))).toBe(loreEffects.shrine);
  expect(researchEffectLine(node(MID_REALM, "spire"))).toBe(loreEffects.spire);
  expect(node(EARLY_REALM, "well").gives.line).toBe(loreDescriptions.well(wellPercent));
  expect(node(EARLY_REALM, "shrine").gives.line).toBe(loreDescriptions.shrine);
  expect(node(MID_REALM, "spire").gives.line).toBe(loreDescriptions.spire);
});

it("assigns every node its castle's era and derives prerequisite link states from leadsTo", () => {
  expect([-1, 0, 1, 3, 5].map(researchEraForLevel)).toEqual([0, 0, 1, 3, 3]);
  expect(readResearchTree(MID_REALM).map(({ key, era }) => [key, era])).toEqual([
    [`row-${research.FIELDS_RESEARCH}`, 0],
    [`row-${research.TOOLS_RESEARCH}`, 0],
    [`row-${research.CONSCRIPTION_RESEARCH}`, 1],
    ["well", 0],
    ["shrine", 1],
    ["spire", 2],
    [`row-${research.OATH_SLOTS_RESEARCH}`, 1],
    [`row-${research.STAMINA_RESEARCH}`, 3],
    [`row-${research.RATIONS_RESEARCH}`, 3],
    [`row-${research.DOCTRINE_RESEARCH}`, 2],
    [`row-${research.HOMECOMING_RESEARCH}`, 3],
    [`row-${research.PACK_LOAD_RESEARCH}`, 2],
    [`row-${research.ARCHITECTURE_RESEARCH}`, 2],
    [`row-${research.TROOP_CAPACITY_RESEARCH}`, 3],
  ]);
  const links = (realm: RealmResearchFacts) => readResearchLinks(readResearchTree(realm)).map(({ state }) => state);
  expect(readResearchLinks(readResearchTree(EARLY_REALM))).toEqual([
    { key: "well->shrine", from: "well", to: "shrine", state: "locked" },
    { key: "shrine->spire", from: "shrine", to: "spire", state: "locked" },
  ]);
  expect(links(MID_REALM)).toEqual(["done", "locked"]);
  expect(links({ ...MID_REALM, castleLevel: RealmLevels.Kingdom })).toEqual(["done", "ready"]);
});

it("keeps the site on a lore card and names the action it unlocks", () => {
  const lore = readResearchTree(EARLY_REALM).filter((node) => node.loreReward);
  expect(lore.map((node) => [node.figure.now, node.caption])).toEqual([
    [
      words.researchTree.caption.atSite(words.well),
      words.researchTree.caption.well(formatPercent(nativeRuleConstants.WELL_REFILL_PERCENT / 100)),
    ],
    [words.researchTree.caption.atSite(words.shrine), words.oathPick.title],
    [words.researchTree.caption.atSite(words.spireWord), words.researchTree.caption.spire],
  ]);
});

it("has a compact silhouette for every research node", () => {
  for (const { icon } of readResearchTree(COMPLETE_ROWS_REALM)) expect(courtIcon(icon), icon).not.toBe(iconUrl(icon));
});
