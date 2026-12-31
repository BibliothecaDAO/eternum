import { nonEmpty } from "@/testing/non-empty";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { pastureCapForLevel } from "@bibliothecadao/eternum";
import { realmMeaning } from "@/ui/design-system/domain-icon-meaning";
import { buildingForms } from "../build/building-names";
import { BuildingType, REALM_LEVELS, formatCharge, PET_KINDS } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";

import { MID_REALM } from "../research/progression-fixture";
import { readResearchTree } from "../research/research-tree";
import { CastleView } from "./castle-view";

const side = { level: 1, art: "realm-1", plots: 18, wheatStore: 1, laborStore: 1, slots: 4, maxArmySize: 1 } as const;

it("names each of the castle's lore cards on the card itself, and opens the one pressed", () => {
  const castle = readResearchTree(MID_REALM).filter((node) => node.loreReward !== undefined);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onLore = vi.fn();
  act(() =>
    root.render(
      <>
        <DrawnSheet />
        <CastleView
          now={side}
          laborRate="+1.7/min"
          lore={castle}
          upgrade={undefined}
          onLore={onLore}
          onClose={() => {}}
        />
      </>,
    ),
  );
  const cards = [...host.querySelectorAll<HTMLElement>("[data-node]")];
  expect(cards.map(seenText)).toEqual(castle.map(({ name }) => name));
  act(() => cards.find(({ dataset }) => dataset.node === "shrine")!.click());
  expect(onLore).toHaveBeenCalledWith("shrine");
  act(() => root.unmount());
  host.remove();
});

it("opens the collection beside the levels even when a full store would fall short", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const amount = 3000;
  const clearing = { count: words.clearing.count(1, PET_KINDS.length), open: vi.fn() };

  act(() =>
    root.render(
      <>
        <DrawnSheet />
        <CastleView
          now={side}
          clearing={clearing}
          laborRate="+1/min"
          lore={[]}
          onLore={vi.fn()}
          onClose={vi.fn()}
          upgrade={{
            next: { ...side, level: 2, art: "realm-2" },
            prices: [{ of: "labor", amount, short: true }],
            refusal: { reason: { kind: "short", of: "labor", held: 1, need: amount, counted: "limit" } },
            sending: false,
            onUpgrade: vi.fn(),
          }}
        />
      </>,
    ),
  );
  const collection = host.querySelector<HTMLButtonElement>(
    `[data-compare-head] button[aria-label="${words.clearing.name}"]`,
  )!;
  expect(collection.getAttribute("aria-description")).toBe(clearing.count);
  expect(collection.textContent).toContain(clearing.count);
  act(() => collection.click());
  expect(clearing.open).toHaveBeenCalledOnce();
  expect(host.textContent).toContain(words.needsOverLimit(formatCharge(amount), words.labor, "1"));
  act(() => root.unmount());
  host.remove();
});

it("compares the Pasture cap for every castle upgrade", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const rank = (level: number) => ({ ...side, level, art: realmMeaning(level) });
  for (const level of nonEmpty(REALM_LEVELS.slice(0, -1).keys())) {
    act(() =>
      root.render(
        <>
          <DrawnSheet />
          <CastleView
            now={rank(level)}
            laborRate="+1/min"
            lore={[]}
            onLore={vi.fn()}
            onClose={vi.fn()}
            upgrade={{ next: rank(level + 1), prices: [], refusal: undefined, sending: false, onUpgrade: vi.fn() }}
          />
        </>,
      ),
    );
    const row = [...host.querySelectorAll("[data-compare-row]")].find(
      (entry) => entry.querySelector("[data-compare-word]")?.textContent === buildingForms(BuildingType.Pasture).other,
    );
    expect([...row!.querySelectorAll("[data-compare-figure]")].map(seenText)).toEqual(
      [level, level + 1].map((n) => String(pastureCapForLevel(n))),
    );
    expect([...host.querySelectorAll("[data-compare-head] [data-compare-figure]")].map(seenText)).toEqual(
      REALM_LEVELS.slice(level, level + 2),
    );
  }
  act(() => root.unmount());
  host.remove();
});
