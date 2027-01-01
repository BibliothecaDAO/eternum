// @vitest-environment jsdom
import { outputResearchOf } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import {
  BuildingType,
  formatCharge,
  PET_KINDS,
  FRONTIER_BUILDING_TYPES,
  rankName,
  RealmLevels,
  sharedWords,
  TroopType,
} from "@bibliothecadao/types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { troopTypeMeaning } from "@/ui/design-system/domain-icon-meaning";
import { troopTraits } from "../deploy/troop-figures";
import { EARLY_REALM, MID_REALM, PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { readResearchTree, type RealmResearchFacts } from "../research/research-tree";
import { buildingResearch } from "../research/research-facts";
import { BuildingCardView } from "./building-card";
import type { CardMakes } from "./building-screen";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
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

const Card = (view: Parameters<typeof BuildingCardView>[0]) => (
  <>
    <DrawnSheet />
    <BuildingCardView {...view} />
  </>
);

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
  const onAsk = vi.fn();
  act(() =>
    root.render(
      <Card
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
                fix: () => ({ icon: "realm", word: words.researchTree.levelUpCastle, onFix }),
                onResearch,
                removal: {
                  asking: false,
                  busy: false,
                  refund: { back: 150, storageFull: false },
                  ask: onAsk,
                  keep: vi.fn(),
                  remove: vi.fn(),
                },
              }
        }
        onClose={() => undefined}
      />,
    ),
  );
  return { onResearch, onFix, onAsk };
};
const card = () => host.querySelector("[data-building-card]")!;
const rows = () =>
  [...card().querySelectorAll("[data-compare-row]")].map((row) => [
    row.querySelector("[data-compare-word]")!.textContent,
    row.querySelector("[data-line]")?.textContent,
    ...[...row.querySelectorAll("[data-compare-figure]")].map((figure) => figure.textContent),
  ]);
const fieldsRow = (realm: RealmResearchFacts) => {
  const { name, gives, figure } = nodeOf(realm, research.FIELDS_RESEARCH);
  return { name, line: gives.line, ...figure };
};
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
    [fieldsRow(MID_REALM).name, fieldsRow(MID_REALM).line, outputPercent(MID_REALM, 1), outputPercent(MID_REALM, 2)],
  ]);
  act(() => buttonSeen(host, words.researchTree.upgrade)!.click());
  expect(onResearch).toHaveBeenCalledWith();
  expect(card().querySelector("[data-compare-head]")).toBeNull();
});

it("says why the castle has not opened the row, with the one way on in the verb's place", () => {
  const { onFix } = draw(research.CONSCRIPTION_RESEARCH, { realm: EARLY_REALM });
  expect([...host.querySelectorAll("button")].map(seenText)).not.toContain(words.researchTree.upgrade);
  expect(card().textContent).toContain(words.researchTree.needsLevel(rankName(RealmLevels.City)));
  act(() => buttonSeen(host, words.researchTree.levelUpCastle)!.click());
  expect(onFix).toHaveBeenCalled();
});

it("shows the short price next to the disabled upgrade and keeps deletion available", () => {
  const realm = { ...MID_REALM, essence: 0 };
  const { onResearch } = draw(research.FIELDS_RESEARCH, { realm });
  const price = nodeOf(realm, research.FIELDS_RESEARCH).essence!;
  const label = [formatCharge(price), words.essence, words.researchTree.states.short].join(" ");
  expect(card().querySelector(`[role="img"][aria-label="${label}"]`)).not.toBeNull();
  const upgrade = buttonSeen(host, words.researchTree.upgrade)!;
  expect(upgrade.disabled).toBe(true);
  act(() => upgrade.click());
  expect(onResearch).not.toHaveBeenCalled();
  expect(buttonSeen(host, words.buildingPanel.delete)!.disabled).toBe(false);
  expect(card().textContent).not.toContain(words.noProduction);
});

it("reserves Architecture previews for adjacency buildings", () => {
  const rules = {
    rooms: 4,
    petBps: [100],
    gains: [{ place: BuildingType.Pond, building: BuildingType.ResourceWheat, gain_bps: 2000 }],
  };
  expect(buildingResearch(BuildingType.Pond, rules)).toBe(research.ARCHITECTURE_RESEARCH);
  expect(buildingResearch(BuildingType.Pasture, rules)).toBeUndefined();
});

it.each([
  { taken: 1, waiting: 0, swap: false },
  { taken: 4, waiting: 3, swap: false },
  { taken: 4, waiting: 1, swap: true },
])(
  "keeps the collection available with $taken housed and $waiting waiting (swap $swap)",
  ({ taken, waiting, swap }) => {
    const house = vi.fn();
    const moves = [
      { id: 1n, pasture: null },
      { id: 2n, pasture: { col: 11, row: 13 } },
    ];
    const open = vi.fn();
    const meadow = vi.fn();
    const fill = { of: "pets" as const, taken, rooms: 4 };
    const count = words.clearing.count(1, PET_KINDS.length);
    act(() =>
      root.render(
        <Card
          name={sharedWords.buildingNames[BuildingType.Pasture]}
          icon="pasture"
          standing={1}
          makes={undefined}
          node={undefined}
          place={{ strengthBps: 1000, fill, waiting }}
          orders={{
            sending: false,
            fix: () => undefined,
            onResearch: vi.fn(),
            pasture: { clearing: { count, open }, meadow, housing: swap ? { moves, busy: false, house } : undefined },
            removal: { asking: false, busy: false, refund: undefined, ask: vi.fn(), keep: vi.fn(), remove: vi.fn() },
          }}
          onClose={vi.fn()}
        />,
      ),
    );
    expect(card().textContent).toContain(words.places.pets(fill));
    expect(card().textContent).toContain(words.clearing.waiting(waiting));
    const collection = buttonSeen(host, words.clearing.name)!;
    expect(collection.textContent).toContain(count);
    const view = buttonSeen(host, words.clearing.meadow)!;
    act(() => view.click());
    expect(meadow).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    if (swap) {
      act(() => buttonSeen(host, words.places.fill(1))!.click());
      expect(house).toHaveBeenCalledOnce();
    } else {
      expect([...card().querySelectorAll("button")].map(seenText)).not.toContain(words.places.fill(0));
    }
    act(() => collection.click());
    expect(open).toHaveBeenCalledOnce();
  },
);

it("asks before it deletes, keeps the building on Cancel, and deletes on Delete", () => {
  const remove = vi.fn();
  const keep = vi.fn();
  const { onAsk } = draw(research.FIELDS_RESEARCH);
  act(() => buttonSeen(host, words.buildingPanel.delete)!.click());
  expect(onAsk).toHaveBeenCalledOnce();
  act(() =>
    root.render(
      <Card
        name="Farm"
        icon="farm"
        standing={4}
        makes={undefined}
        node={undefined}
        orders={{
          sending: false,
          fix: () => undefined,
          onResearch: vi.fn(),
          removal: {
            asking: true,
            busy: false,
            refund: { back: 1_500, storageFull: false },
            ask: vi.fn(),
            keep,
            remove,
          },
        }}
        onClose={() => undefined}
      />,
    ),
  );
  expect(seenText(host.querySelector("[data-removal-refund]")!)).toBe(words.buildingPanel.refund("1,500"));
  act(() => buttonSeen(host, words.cancel)!.click());
  expect([keep.mock.calls.length, remove.mock.calls.length]).toEqual([1, 0]);
  act(() =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${words.buildingPanel.confirmDelete}"]`)!.click(),
  );
  expect(remove).toHaveBeenCalledOnce();
});

it("reads a viewer's building as it stands: what it makes and its level, with nothing to pay or order", () => {
  draw(research.FIELDS_RESEARCH, { viewer: true, makes: { icon: "wheat", rate: "+25/min" } });
  expect(card().textContent).toContain("+25/min");
  expect(card().textContent).toContain("4 buildings");
  expect(rows()).toEqual([[fieldsRow(MID_REALM).name, fieldsRow(MID_REALM).line, outputPercent(MID_REALM, 1)]]);
  // The sheet's close is its one control.
  expect([...host.querySelectorAll("button")].map((each) => each.getAttribute("aria-label"))).toEqual(["Close"]);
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
        <Card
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
