import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { afterEach, beforeEach, expect, it } from "vitest";

import { formatDuration, layerName, sharedWords, TroopType } from "@bibliothecadao/types";

import { picturesOf } from "@/testing/game-interface";
import { ARMY_FACES, armyFaceMeaning } from "@/ui/design-system/army-face";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { nonEmpty } from "@/testing/non-empty";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { VETERAN_ARMY } from "../research/progression-fixture";
import { combatMarkOf } from "../sites/combat-mark";
import type { ArmyView } from "./army-detail";
import { armyPanel } from "./army-screen";

beforeEach(giveTestPageAnInterfaceSurface);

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
  const panel = armyPanel(view, { look: LOOK, width: 380, height: 700 });
  if (army.stamina) expect(picturesOf(panel)).toContain(courtIcon("stamina"));
  const drawn = drawPart(LOOK, panel);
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
  const face = ARMY_FACES.find(({ troop, skin }) => troop === TroopType.Knight && skin)!;
  const art = armyFaceMeaning(face);
  const panel = armyPanel(
    {
      label: "Army",
      side: "enemy",
      army: { ...VETERAN_ARMY, category: face.troop, art },
      oaths: null,
      combat: () => [forecast],
      close: () => {},
    },
    { look: LOOK, width: 380, height: 700 },
  );
  expect(picturesOf(panel)).toContain(iconUrl(art, 128));
  const drawn = drawPart(LOOK, panel);
  clear = drawn.clear;
  const head = drawn.surface.querySelector('[data-army-step="stats"]')!;
  const fight = drawn.surface.querySelector("[data-forecast]")!;
  expect(head.compareDocumentPosition(fight)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect([...head.querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"))).toEqual([]);
});

it("wears each troop's combat mark beside its strength, and none for an army of unknown troops", () => {
  const marks = (category: TroopType | undefined) =>
    [...stats({ category }).querySelectorAll('[role="img"]')].map((mark) => mark.getAttribute("aria-label"));
  for (const category of nonEmpty(Object.values(TroopType)))
    expect(marks(category)).toEqual([combatMarkOf(category).label]);
  expect(marks(undefined)).toEqual([]);
});

it("names the army and its layer above the exact troop count", () => {
  const kind = sharedWords.frontierTroopNames[TroopType.Knight].other;
  const strength = stats({ kind, troops: 1_498, ethereal: 2 });
  const panel = strength.closest("[data-kit-sheet]")!;
  expect(panel.textContent).toContain(kind);
  expect(panel.textContent).toContain(layerName(2));
  expect(strength.textContent).toBe(`${words.troops}1,498`);
});
