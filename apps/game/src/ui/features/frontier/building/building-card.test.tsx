// @vitest-environment jsdom
import { outputResearchOf } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { FRONTIER_BUILDING_TYPES, rankName, RealmLevels, TroopType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { troopTraits } from "../deploy/troop-figures";
import { EARLY_REALM, MID_REALM, PRESET_TROOP_FIGURES } from "../research/progression-fixture";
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
const fieldsRow = (realm: RealmResearchFacts) => {
  const { name, gives, figure } = nodeOf(realm, research.FIELDS_RESEARCH);
  return { name, line: gives.line, ...figure };
};
const button = (text: RegExp) =>
  [...host.querySelectorAll("button")].find((each) =>
    text.test(each.getAttribute("aria-label") ?? each.textContent ?? ""),
  );

it("says what all the Farms make as one number, with no formula for it", () => {
  draw(research.FIELDS_RESEARCH, { makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  // How many stand, counted as buildings (owner, 27 October: "6 buildings instead of 6 standing").
  expect(card().textContent).toContain("4 buildings");
  expect(card().textContent).not.toContain("standing");
  // Never a formula on the card (owner, 26 October: "its a game not a math demo").
  expect(card().textContent).not.toMatch(/×|\(\d|\d \+ \d/);
});

it("reads the Farm's output now against the next level, and researches it", () => {
  const { onResearch } = draw(research.FIELDS_RESEARCH);
  expect(rows()).toEqual([
    [
      fieldsRow(MID_REALM).name,
      fieldsRow(MID_REALM).line,
      outputPercent(MID_REALM, 1),
      "→",
      outputPercent(MID_REALM, 2),
    ],
  ]);
  act(() => button(/^Upgrade$/)!.click());
  expect(onResearch).toHaveBeenCalledWith();
  const compare = card().querySelector("[data-compare]")!.textContent!;
  expect(compare).toContain(words.researchTree.level(1));
  expect(compare).toContain(words.researchTree.level(2));
});

it("keeps Research, dimmed, while the castle has not opened the row, saying why with its fix", () => {
  const { onResearch, onFix } = draw(research.CONSCRIPTION_RESEARCH, { realm: EARLY_REALM });
  const verb = button(/^Upgrade$/)!;
  expect(verb.disabled).toBe(true);
  expect(verb.textContent).toBe(words.researchTree.needsLevel(rankName(RealmLevels.City)));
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
          node={nodeOf({ ...MID_REALM, essence: 500 }, research.TOOLS_RESEARCH)}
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

it("reads a viewer's building as it stands: what it makes and its level, with nothing to pay or order", () => {
  draw(research.FIELDS_RESEARCH, { viewer: true, makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  expect(card().textContent).toContain("4 buildings");
  expect(rows()).toEqual([[fieldsRow(MID_REALM).name, fieldsRow(MID_REALM).line, outputPercent(MID_REALM, 1)]]);
  // The sheet's close is its one control.
  expect([...host.querySelectorAll("button")].map((each) => each.getAttribute("aria-label"))).toEqual(["Close"]);
  expect(host.querySelector(".ui-window__foot")?.textContent ?? "").toBe("");
  expect(card().textContent).not.toMatch(/Essence|labor|Needs/);
});

it("says under every research figure, on every building's card, what the figure does", () => {
  const rowsRaised = new Set(FRONTIER_BUILDING_TYPES.map(outputResearchOf).filter((row) => row !== undefined));
  expect([...rowsRaised].sort((a, b) => a - b)).toEqual([
    research.FIELDS_RESEARCH,
    research.TOOLS_RESEARCH,
    research.CONSCRIPTION_RESEARCH,
  ]);
  for (const row of rowsRaised) {
    const node = nodeOf(MID_REALM, row);
    draw(row);
    expect(rows().map(([word, line]) => [word, line])).toEqual([[node.name, node.gives.line]]);
  }
});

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
