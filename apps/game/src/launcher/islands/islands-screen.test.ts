import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

import { type IslandsFacts, islandsScreen } from "./islands-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
] as const;
const { frontier, blitz, eternum } = sharedWords.gameModeNames;
const islands = words.launcherIslands;

let view: UiView;
let surface: HTMLElement;
const choose = vi.fn();
const enter = vi.fn();

const FACTS: IslandsFacts = {
  signs: {
    frontier: { line: words.dayOfSeason("12", "50"), open: true },
    blitz: { line: words.blitzQueue.openNow, open: true },
    eternum: { line: islands.closed, open: false },
  },
  chosen: "frontier",
  choose,
  games: null,
  enter: { word: words.app.enter, note: islands.youAre(frontier, 12), press: enter },
  results: null,
  failure: null,
  purse: { lords: "320", fragments: "1.2K" },
  open: vi.fn(),
};
const stand = (
  facts: Partial<IslandsFacts>,
  screen: (typeof SIZES)[number] = SIZES[1],
  at: [number, number] = [180, 300],
) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => islandsScreen({ ...FACTS, ...facts }, screen, () => at));
};
const buttons = () => [...surface.querySelectorAll("button")];
const pressLabelled = (start: string) =>
  buttons()
    .find((each) => each.getAttribute("aria-label")?.startsWith(start))!
    .click();

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});
afterEach(() => {
  view.dispose();
  surface.remove();
  vi.clearAllMocks();
});

it.each(SIZES)("shows every word whole at $width wide", (screen) => {
  stand({}, screen);
  expect(buttons().some((each) => each.getAttribute("aria-label")?.startsWith(frontier))).toBe(true);
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
});

it("keeps an island's sign above the seasons to choose from, and whole on the page", () => {
  const seasons = [
    { key: "1", label: words.seasonNamed(1) },
    { key: "2", label: words.seasonNamed(2) },
  ];
  const at: [number, number] = [385, SIZES[0].height - 90];
  stand({ games: { choices: seasons, chosen: "1", choose: vi.fn() } }, SIZES[0], at);
  const edges = ({ style }: HTMLElement) => ({
    foot: parseFloat(style.top) + parseFloat(style.height),
    right: parseFloat(style.left) + parseFloat(style.width),
  });
  const sign = edges(buttons().find((each) => each.getAttribute("aria-label")?.startsWith(frontier))!);
  const tabs = surface.querySelector<HTMLElement>("[role=tablist]")!;
  expect(tabs.textContent).toContain(seasons[0]!.label);
  expect(sign.foot).toBeLessThanOrEqual(parseFloat(tabs.style.top));
  expect(sign.right).toBeLessThanOrEqual(SIZES[0].width);
});

it("chooses an open island by its sign, and offers no press on one that is not open", () => {
  stand({});
  pressLabelled(blitz);
  expect(choose.mock.calls).toEqual([["blitz"]]);
  expect(nonEmpty(buttons()).some((each) => each.getAttribute("aria-label")?.startsWith(eternum))).toBe(false);
});

it("enters the chosen game, and has no button to press when it cannot be entered yet", () => {
  stand({});
  pressLabelled(words.app.enter);
  expect(enter).toHaveBeenCalledOnce();
  stand({ enter: null });
  expect(nonEmpty(buttons()).some((each) => each.getAttribute("aria-label")?.startsWith(words.app.enter))).toBe(false);
});
