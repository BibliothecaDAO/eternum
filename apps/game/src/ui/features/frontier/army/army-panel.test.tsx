// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import { formatDuration, TroopType } from "@bibliothecadao/types";
import { COMBAT_MARK_WORDS, FULL_IN, UNIT_DETAILS_WORDS } from "@/ui/design-system/kit/words";
import { EARLY_ARMY } from "../research/progression-fixture";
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
it("shows the portrait combat mark, stamina meter, and Full in without inline trait chips", () => {
  act(() => root.render(<ArmyDetail army={{ ...EARLY_ARMY, stamina: { current: 18, max: 140, perExplore: 20 } }} />));
  const stats = host.querySelector('[data-army-step="stats"]')!;
  expect(stats.querySelector('[aria-label="1,500 troops"]')).toBeNull();
  expect(stats.querySelector("[data-troop-trait-strip]")).toBeNull();
  expect(stats.querySelector(`[data-combat-mark="${COMBAT_MARK_WORDS.blade}"]`)).not.toBeNull();
  expect(stats.textContent).not.toContain(COMBAT_MARK_WORDS.blade);
  expect(stats.textContent).not.toContain(UNIT_DETAILS_WORDS.strikeRule.blade);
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
  expect(host.querySelector("[data-troop-trait-strip]")).toBeNull();
  expect(host.querySelector(`[data-combat-mark="${COMBAT_MARK_WORDS.bow}"]`)).not.toBeNull();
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

it("keeps Full in on its own row below stamina and renders the portrait combat mark for every troop type", () => {
  const partialSeconds = 1 * 3_600 + 34 * 60;
  for (const category of Object.values(TroopType)) {
    const mark = combatMarkOf(category);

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

    expect(host.querySelector("[data-troop-trait-strip]")).toBeNull();
    expect(host.querySelector(`.army-detail__portrait [data-combat-mark="${mark.label}"]`)).not.toBeNull();
    const body = host.querySelector(".army-detail__body")!;
    const staminaLine = body.querySelector("[data-stamina-line]");
    const fullRow = body.querySelector(".army-detail__row");
    expect([...body.children]).toEqual([staminaLine, fullRow]);
    expect(fullRow?.querySelector(".army-detail__full")?.textContent).toBe(
      `${FULL_IN} ${formatDuration(partialSeconds)}`,
    );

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
    expect(host.querySelector(".army-detail__full")).toBeNull();
    expect(host.querySelector(".army-detail__row")).toBeNull();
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

  act(() =>
    root.render(
      <ArmyDetail
        army={{
          ...EARLY_ARMY,
          stamina: { current: 100, max: 324, perExplore: 20 },
          secondsToFull: partialSeconds,
        }}
        refill={
          <button type="button" data-use-stamina-refill="">
            Refill
          </button>
        }
      />,
    ),
  );
  const row = host.querySelector(".army-detail__row")!;
  expect(row.querySelector("[data-use-stamina-refill]")).not.toBeNull();
  expect(row.querySelector(".army-detail__full")?.textContent).toBe(`${FULL_IN} ${formatDuration(partialSeconds)}`);
});
