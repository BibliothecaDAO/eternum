import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { afterEach, beforeAll, expect, it } from "vitest";

import { slotsCard } from "./army-slots";
import type { ArmyView } from "./army-view";
import { frameScreen, type FrameView } from "./frame-screen";

const look = hudLook("frontier", false);
const REALM_HEIGHT = 230;
const MINIMAP_HEIGHT = 304;

const army = (id: number): ArmyView => ({
  kind: "army",
  id,
  label: `${id},000`,
  number: id,
  icon: undefined,
  stamina: undefined,
  staminaText: "",
  troops: `${id},000`,
  selected: false,
  oathWaiting: false,
  pick: () => {},
});

const standing = (label: string, height: number) => column([], { height, element: { tag: "section", label } });

const desktop: FrameView = {
  form: "desktop",
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  partIn: (name) => (name === "minimap" ? { build: () => standing(words.hud.minimap, MINIMAP_HEIGHT) } : null),
  coveredByWeb: false,
  bar: () => null,
  float: [],
  realmCard: () => standing(words.realm, REALM_HEIGHT),
  armies: (width, room) => slotsCard(look, { slots: [1, 2, 3, 4, 5, 6].map(army) }, width, room),
  tray: null,
  tabs: null,
  crown: null,
  places: null,
  menu: null,
  watching: [],
  watchingPanel: null,
  visit: null,
  layers: null,
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const pageTop = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.top || "0") + pageTop(element.parentElement) : 0;

const armiesAndMinimapAt = (height: number) => {
  const drawn = drawPart(look, frameScreen(look, desktop, 1600, height));
  clear = drawn.clear;
  const named = (name: string) => drawn.surface.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!;
  const armies = named(words.armySlot.title);
  return {
    armiesFoot: pageTop(armies) + parseFloat(armies.style.height),
    minimapTop: pageTop(named(words.hud.minimap)),
    armies: armies.querySelectorAll("button").length,
  };
};

it.each([900, 1080])("keeps the armies above the minimap on a page %i high, each still in the list", (height) => {
  const { armiesFoot, minimapTop, armies } = armiesAndMinimapAt(height);
  expect(minimapTop).toBeGreaterThan(0);
  expect(armiesFoot).toBeLessThan(minimapTop);
  expect(armies).toBe(6);
});
