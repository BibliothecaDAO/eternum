import { afterEach, expect, it } from "vitest";

import { formatDuration, TroopType } from "@bibliothecadao/types";

import { nonEmpty } from "@/testing/non-empty";
import { drawPart } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { VETERAN_ARMY } from "../research/progression-fixture";
import { combatMarkOf } from "../sites/combat-mark";
import type { ArmyView } from "./army-detail";
import { armyPanel } from "./army-screen";

const LOOK = hudLook("frontier", true);
const SECONDS = 4 * 3_600 + 28 * 60;

let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const stats = (army: Partial<ArmyView>) => {
  clear?.();
  const view = {
    label: "Army",
    side: "own",
    army: { ...VETERAN_ARMY, ...army },
    oaths: null,
    close: () => {},
  } as const;
  const drawn = drawPart(LOOK, armyPanel(view, { look: LOOK, width: 380, height: 700 }));
  clear = drawn.clear;
  return drawn.surface.querySelector('[data-army-step="stats"]')!;
};

it("reads the bar beside its figures, and when it is full while it fills", () => {
  const filling = stats({ stamina: { current: 169, max: 348, perExplore: 20 }, secondsToFull: SECONDS });
  const sheet = filling.closest("[data-kit-sheet]")!;
  const meter = sheet.querySelector(`[role="meter"][aria-label="${words.stamina}"]`)!;
  expect([meter.getAttribute("aria-valuenow"), meter.getAttribute("aria-valuemax")]).toEqual(["169", "348"]);
  expect(sheet.querySelector("[data-stamina-line]")!.textContent).toContain("169/348");
  expect(sheet.textContent).toContain(`${words.fullIn} ${formatDuration(SECONDS)}`);
  expect(
    stats({ stamina: { current: 348, max: 348, perExplore: 20 }, secondsToFull: 0 }).closest("[data-kit-sheet]")!
      .textContent,
  ).not.toContain(words.fullIn);
});

it("heads an enemy's fight with its name and stamina, its portrait left to the fight", () => {
  const forecast = column([], { height: 160, element: { tag: "div", attributes: { "data-forecast": "" } } });
  const panel = armyPanel(
    {
      label: "Army",
      side: "enemy",
      army: { ...VETERAN_ARMY, category: TroopType.Knight },
      oaths: null,
      combat: () => [forecast],
      close: () => {},
    },
    { look: LOOK, width: 380, height: 700 },
  );
  const drawn = drawPart(LOOK, panel);
  clear = drawn.clear;
  const head = drawn.surface.querySelector('[data-army-step="stats"]')!;
  const fight = drawn.surface.querySelector("[data-forecast]")!;
  expect(head.compareDocumentPosition(fight)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect([...head.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"))).toEqual([]);
});

it("wears each troop's combat mark on its portrait, and none for an army of unknown troops", () => {
  const marks = (category: TroopType | undefined) =>
    [...stats({ category }).querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"));
  for (const category of nonEmpty(Object.values(TroopType)))
    expect(marks(category)).toEqual([combatMarkOf(category).label]);
  expect(marks(undefined)).toEqual([]);
});

it("names an army on two lines, its count under its kind, and says both as one name", () => {
  const head = stats({ kind: "Knights", troops: 1_498 }).querySelector("h2")!;
  expect(head.getAttribute("aria-label")).toBe("Army");
  expect([...head.querySelectorAll("*")].map((line) => line.textContent).filter(Boolean)).toEqual(["Knights", "1,498"]);
});
