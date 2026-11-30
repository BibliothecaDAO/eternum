// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { formatDuration, TroopType } from "@bibliothecadao/types";
import { COMBAT_MARK_WORDS, FULL_IN, TROOP_TRAIT_WORDS, UNIT_DETAILS_WORDS } from "@/ui/design-system/kit/words";
import { troopTraits } from "../deploy/troop-figures";
import { EARLY_ARMY, PRESET_TROOP_FIGURES } from "../research/progression-fixture";
import { combatMarkOf } from "../sites/combat-mark";
import { ArmyDetail } from "./army-panel";
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
it("shows the troop class mark and trait strip instead of a duplicated count, beside stamina and Full in", () => {
  act(() => root.render(<ArmyDetail army={{ ...EARLY_ARMY, stamina: { current: 18, max: 140, perExplore: 20 } }} />));
  const stats = host.querySelector('[data-army-step="stats"]')!;
  expect(stats.querySelector('[aria-label="1,500 troops"]')).toBeNull();
  expect(stats.querySelector(`[data-combat-mark="${COMBAT_MARK_WORDS.blade}"]`)).not.toBeNull();
  const strip = stats.querySelector("[data-troop-trait-strip]")!;
  expect(strip.textContent).toContain(COMBAT_MARK_WORDS.blade);
  for (const pill of TROOP_TRAIT_WORDS.pills(troopTraits(EARLY_ARMY.category!), PRESET_TROOP_FIGURES)) {
    expect(strip.textContent).toContain(pill);
  }
  expect(strip.textContent).not.toContain(UNIT_DETAILS_WORDS.strikeRule.blade);
  expect(strip.textContent).not.toMatch(/full damage|hits together/i);
  expect(strip.textContent).not.toContain("· -");
  expect(stats.textContent).toContain("Full in 4h");
  const meter = host.querySelector('[role="meter"][aria-label="stamina"]')!;
  expect([meter.getAttribute("aria-valuenow"), meter.getAttribute("aria-valuemax")]).toEqual(["18", "140"]);
  expect([...meter.querySelectorAll<HTMLElement>("i")].map((fill) => fill.style.width)).toEqual([
    `${(18 / 140) * 100}%`,
  ]);
  expect(meter.closest("[data-stamina-line]")!.textContent).toBe("18/140");

  act(() =>
    root.render(
      <ArmyDetail
        army={{
          ...EARLY_ARMY,
          category: TroopType.Archer,
          stamina: { current: 120, max: 120, perExplore: 20 },
          secondsToFull: 0,
        }}
      />,
    ),
  );
  const rangedStrip = host.querySelector("[data-troop-trait-strip]")!;
  expect(rangedStrip.textContent).toContain(COMBAT_MARK_WORDS.bow);
  for (const pill of TROOP_TRAIT_WORDS.pills(troopTraits(TroopType.Archer), PRESET_TROOP_FIGURES)) {
    expect(rangedStrip.textContent).toContain(pill);
  }
  expect(rangedStrip.textContent).not.toMatch(/full damage|hits together/i);
  expect(host.textContent).not.toContain(FULL_IN);

  const partialSeconds = 4 * 3_600 + 28 * 60;
  act(() =>
    root.render(
      <ArmyDetail
        army={{
          ...EARLY_ARMY,
          category: TroopType.Archer,
          stamina: { current: 169, max: 348, perExplore: 20 },
          secondsToFull: partialSeconds,
        }}
      />,
    ),
  );
  expect(host.querySelector(".army-detail__full")?.textContent).toBe(`${FULL_IN} ${formatDuration(partialSeconds)}`);

  act(() =>
    root.render(
      <ArmyDetail
        army={{
          ...EARLY_ARMY,
          category: TroopType.Archer,
          stamina: { current: 348, max: 348, perExplore: 20 },
          secondsToFull: 0,
        }}
      />,
    ),
  );
  expect(host.querySelector(".army-detail__full")).toBeNull();
});

it("keeps Full in on the same header row as the combat mark and separates secondary trait pills for every troop type", () => {
  const partialSeconds = 1 * 3_600 + 34 * 60;
  for (const category of Object.values(TroopType)) {
    const mark = combatMarkOf(category);
    const pills = TROOP_TRAIT_WORDS.pills(troopTraits(category), PRESET_TROOP_FIGURES);

    act(() =>
      root.render(
        <ArmyDetail
          army={{
            ...EARLY_ARMY,
            category,
            stamina: { current: 100, max: 324, perExplore: 20 },
            secondsToFull: partialSeconds,
          }}
        />,
      ),
    );

    const head = host.querySelector("[data-troop-trait-head]")!;
    const markEl = head.querySelector(`[data-combat-mark="${mark.label}"]`);
    const fullEl = head.querySelector(".army-detail__full");
    expect(markEl).not.toBeNull();
    expect(fullEl?.textContent).toBe(`${FULL_IN} ${formatDuration(partialSeconds)}`);
    expect([...head.children]).toEqual([markEl, fullEl]);

    const traitsRow = host.querySelector("[data-troop-trait-pills]")!;
    expect(traitsRow.parentElement).toBe(head.parentElement);
    for (const pill of pills) {
      expect(traitsRow.textContent).toContain(pill);
      expect(head.textContent).not.toContain(pill);
    }

    act(() =>
      root.render(
        <ArmyDetail
          army={{
            ...EARLY_ARMY,
            category,
            stamina: { current: 324, max: 324, perExplore: 20 },
            secondsToFull: 0,
          }}
        />,
      ),
    );
    const fullHead = host.querySelector("[data-troop-trait-head]")!;
    expect(fullHead.querySelector(`[data-combat-mark="${mark.label}"]`)).not.toBeNull();
    expect(fullHead.querySelector(".army-detail__full")).toBeNull();
    expect(fullHead.children).toHaveLength(1);
    expect(host.querySelector("[data-troop-trait-pills]")!.children).toHaveLength(pills.length);
  }

  act(() =>
    root.render(
      <ArmyDetail
        army={{
          ...EARLY_ARMY,
          category: undefined,
          stamina: { current: 100, max: 324, perExplore: 20 },
          secondsToFull: partialSeconds,
        }}
      />,
    ),
  );
  expect(host.querySelector(".army-detail__row > .army-detail__full")?.textContent).toBe(
    `${FULL_IN} ${formatDuration(partialSeconds)}`,
  );
});
