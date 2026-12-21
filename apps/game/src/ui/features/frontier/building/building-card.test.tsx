// @vitest-environment jsdom
import { logisticsStamina, researchRowCategory } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, nativeStructureConstants } from "@bibliothecadao/eternum/game-client";
import { formatFigure, TroopType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { troopTraits } from "../deploy/troop-figures";
import { MID_REALM, PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { readResearchTree, type RealmResearchFacts } from "../research/research-tree";
import { type CardMakes, BuildingCardView } from "./building-card";
import { words } from "@/ui/design-system/kit/words";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const nodeOf = (realm: RealmResearchFacts, row: number) => readResearchTree(realm).find((node) => node.row === row)!;
const outputPercent = (realm: RealmResearchFacts, tier: number) => `${100 + (tier * realm.board.outputStepBps) / 100}%`;

/** The card as a building's tap opens it, on the lab's realm some days in (a City; Farm rare, Barracks rare). */
const draw = (
  row: number,
  {
    realm = MID_REALM,
    makes,
    standing = 4,
    viewer = false,
  }: { realm?: RealmResearchFacts; makes?: CardMakes; standing?: number; viewer?: boolean } = {},
) => {
  const onResearch = vi.fn();
  const onFix = vi.fn();
  act(() =>
    root.render(
      <BuildingCardView
        name="Farm"
        icon="farm"
        standing={standing}
        makes={makes}
        node={nodeOf(realm, row)}
        orders={
          viewer
            ? undefined
            : {
                sending: false,
                fix: () => ({ icon: "realm", word: "Upgrade the Castle", onFix }),
                perHour: () => undefined,
                onResearch,
                demolish: <button type="button">Delete</button>,
              }
        }
        onClose={() => undefined}
      />,
    ),
  );
  return { onResearch, onFix };
};
const card = () => host.querySelector("[data-building-card]")!;
/** Each figure's row as read: its word, what it does (the line under the word), then its figures. */
const rows = () =>
  [...card().querySelectorAll("[data-compare] > :not(:first-child)")].map((row) =>
    [...row.children].flatMap((cell, index) => {
      const line = cell.querySelector("[data-line]")?.textContent;
      return index === 0
        ? [cell.textContent!.slice(0, cell.textContent!.length - (line?.length ?? 0)), line]
        : [cell.textContent];
    }),
  );
/** The tier gems as drawn: the head's, then the table's now and next. */
const gems = () => [...card().querySelectorAll(".ui-tier")].map((gem) => gem.textContent);
const button = (text: RegExp) =>
  [...host.querySelectorAll("button")].find((each) =>
    text.test(each.getAttribute("aria-label") ?? each.textContent ?? ""),
  );

it("says what all the Farms make as one number, and their research only as gems", () => {
  draw(research.ROW_FARM, { makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  // How many stand, counted as buildings (owner, 27 October: "6 buildings instead of 6 standing").
  expect(card().textContent).toContain("4 buildings");
  expect(card().textContent).not.toContain("standing");
  // The research behind the rate is the gem on the painting's corner, never words for it (owner, 27 October: "why no
  // gems instead of the text ?", "the III as a badge to the barracks icon"), not even on a hover.
  expect(card().querySelector("[data-badged] .ui-tier")?.textContent).toBe("I");
  expect(card().textContent).not.toMatch(/ from (Fields|Tools|Drill)/);
  expect(card().querySelector('[data-tip*=" from "]')).toBeNull();
  // Never a formula on the card (owner, 26 October: "its a game not a math demo").
  expect(card().textContent).not.toMatch(/×|\(\d|\d \+ \d/);
});

it("reads the Farm's output now against the next tier, and researches it", () => {
  const { onResearch } = draw(research.ROW_FARM);
  expect(rows()).toEqual([["Fields", "Farm wheat", outputPercent(MID_REALM, 1), "→", outputPercent(MID_REALM, 2)]]);
  act(() => button(/^Upgrade$/)!.click());
  expect(onResearch).toHaveBeenCalledWith();
  // The tier is its gem, never its word: a Rare Farm holds II, its next tier III.
  expect(gems()).toEqual(["I", "I", "II"]);
  expect(card().textContent).not.toMatch(/Common|Uncommon|Rare|Epic|Legendary/);
});

it("keeps Research, dimmed, when the labor storage cannot hold the tier's price, saying why with its fix", () => {
  const realm: RealmResearchFacts = {
    ...MID_REALM,
    laborStore: (level) => nativeStructureConstants.LABOR_STORES[level]!,
    learned: { ...MID_REALM.learned, [research.ROW_SUPPLY_YARD]: { tier: 4 } },
  };
  const { onResearch, onFix } = draw(research.ROW_SUPPLY_YARD, { realm });
  const verb = button(/^Upgrade$/)!;
  expect(verb.disabled).toBe(true);
  const storeCap = realm.laborStore(realm.castleLevel).toLocaleString("en-US");
  const tierLabor = MID_REALM.price(research.ROW_SUPPLY_YARD, 5).labor.toLocaleString("en-US");
  expect(verb.textContent).toBe(words.researchTree.store(storeCap, tierLabor, "Kingdom"));
  act(() => verb.click());
  expect(onResearch).not.toHaveBeenCalled();
  act(() => button(/^Upgrade the Castle$/)!.click());
  expect(onFix).toHaveBeenCalled();
});

it("says the Essence the Workshops need against what is held and when the realm makes it, beside Research dimmed", () => {
  // The game offers no fix for a price held short of: the line is the whole answer (owner, 27 October).
  const drawWorkshop = (perHour: number | undefined) =>
    act(() =>
      root.render(
        <BuildingCardView
          name="Workshop"
          icon="workshop"
          standing={3}
          makes={undefined}
          node={nodeOf({ ...MID_REALM, essence: 500 }, research.ROW_WORKSHOP)}
          orders={{
            sending: false,
            fix: () => undefined,
            perHour: () => perHour,
            onResearch: vi.fn(),
            demolish: <button type="button">Delete</button>,
          }}
          onClose={() => undefined}
        />,
      ),
    );
  const foot = () => button(/^Upgrade$/)!.closest(".ui-window__foot")!;

  drawWorkshop(250);
  expect(button(/^Upgrade$/)!.disabled).toBe(true);
  expect(foot().textContent).toMatch(/^Needs [\d,.K]+ Essence, have 500 · in \d+[dhms]/);
  expect(foot().querySelectorAll("button")).toHaveLength(1);

  drawWorkshop(0);
  expect(foot().textContent).toMatch(/^Needs [\d,.K]+ Essence, have 500 · /);
  expect(foot().textContent?.endsWith(words.noProduction)).toBe(true);
});

it("shows a training building's one figure, what every new army starts with, now and next", () => {
  draw(research.ROW_SUPPLY_YARD, { standing: 1 });
  expect(card().textContent).toContain("1 building");
  expect(card().textContent).not.toContain("1 buildings");
  const tier = MID_REALM.learned[research.ROW_SUPPLY_YARD]!.tier;
  const bar = (rank: number) =>
    words.researchTree.effects.logistics(formatFigure(MID_REALM.board.staminaBar + logisticsStamina(rank)));
  expect(rows()).toEqual([["Logistics", words.researchTree.everyNewArmy, bar(tier), "→", bar(tier + 1)]]);
  expect(button(/^Upgrade$/)).toBeDefined();
  // Common is I on the card and current column; the next tier is II.
  expect(gems()).toEqual(["I", "I", "II"]);
});

it("at Legendary shows what research gave, with no next column and no Research", () => {
  const legendary: RealmResearchFacts = {
    ...MID_REALM,
    learned: { ...MID_REALM.learned, [research.ROW_FARM]: { tier: 5 } },
  };
  draw(research.ROW_FARM, { realm: legendary });
  expect(rows()).toEqual([["Fields", "Farm wheat", outputPercent(MID_REALM, 5)]]);
  expect(button(/^Upgrade/)).toBeUndefined();
  expect(gems()).toEqual(["V", "V"]);
});

it("reads a viewer's building as it stands: what it makes and its tier, with nothing to pay or order", () => {
  draw(research.ROW_FARM, { viewer: true, makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  expect(card().textContent).toContain("4 buildings");
  expect(rows()).toEqual([["Fields", "Farm wheat", outputPercent(MID_REALM, 1)]]);
  expect(gems()).toEqual(["I", "I"]);
  // The sheet's close is its one control.
  expect([...host.querySelectorAll("button")].map((each) => each.getAttribute("aria-label"))).toEqual(["Close"]);
  expect(host.querySelector(".ui-window__foot")?.textContent ?? "").toBe("");
  expect(card().textContent).not.toMatch(/Essence|labor|Needs/);
});

/** The lab's realm with the Essence and labor for a Scouts' lodge tier. */
const RICH: RealmResearchFacts = { ...MID_REALM, essence: 1_000_000, labor: 15_000 };

it("says under every research figure, on every building's card, what the figure does", () => {
  const buildings = readResearchTree(MID_REALM).filter((node) => researchRowCategory[node.row] !== undefined);
  expect(buildings.map(({ row }) => row).sort((a, b) => a - b)).toEqual(
    Object.keys(researchRowCategory)
      .map(Number)
      .sort((a, b) => a - b),
  );
  for (const node of buildings) {
    draw(node.row);
    const shown = rows().map(([word, line]) => [word, line]);
    expect(shown).toEqual(node.figures.map(({ name, line }) => [name, line]));
    for (const [, line] of shown) expect(line).toMatch(/\w{3,}/);
  }
});

for (const row of [research.ROW_KNIGHT_OATHS, research.ROW_SCOUT_OATHS, research.ROW_ARCHER_OATHS]) {
  it(`shows the two free Oath slots and lets its building research a third on row ${row}`, () => {
    const { onResearch } = draw(row, { realm: { ...RICH, standing: { ...RICH.standing, [row]: 1 } } });
    expect(card().textContent).toContain("2 Oath slots");
    expect(card().textContent).toContain("3 Oath slots");
    expect(card().textContent).not.toContain(words.untrained);
    act(() => button(/^Upgrade Oath slots$/)!.click());
    expect(onResearch).toHaveBeenCalledWith();
  });
}

it("renders clean plain troop traits on troop building cards with zero dot-minus separators or em-dashes", () => {
  for (const category of [TroopType.Knight, TroopType.Archer, TroopType.Paladin]) {
    act(() =>
      root.render(
        <BuildingCardView
          name="Barracks"
          icon="barracks"
          standing={1}
          makes={{ icon: troopTypeMeaning(category), rate: "+10/min" }}
          troop={{ category, figures: PRESET_TROOP_FIGURES }}
          node={undefined}
          orders={undefined}
          onClose={() => undefined}
        />,
      ),
    );
    const traitCard = card().querySelector(`[data-troop-trait-card="${category}"]`)!;
    const traits = troopTraits(category);
    expect(traitCard.textContent).toContain(words.combatMark[traits.mark]);
    for (const line of words.troopTrait.lines(traits, PRESET_TROOP_FIGURES)) {
      expect(traitCard.textContent).toContain(line);
    }
    expect(traitCard.textContent).not.toContain(words.unitDetails.strikeRule.blade);
    expect(traitCard.textContent).not.toMatch(/full damage|hits together/i);
    expect(traitCard.textContent).not.toContain("· -");
    expect(traitCard.textContent).not.toContain("—");
  }
});
