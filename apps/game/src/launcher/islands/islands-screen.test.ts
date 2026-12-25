import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import type { IslandsPlace } from "@/three/launcher/islands";
import type { PlaceScreen } from "@/three/launcher/place";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { type IslandGame, type IslandsFacts, islandsScreen } from "./islands-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
] as const;
const { frontier, blitz, eternum } = sharedWords.gameModeNames;
const CLOSED = words.launcherIslands.closed;

let view: UiView;
let surface: HTMLElement;
const pick = vi.fn();
const enter = vi.fn();

const gameNamed = (number: number, entry: IslandGame["entry"] = { word: words.app.enter, press: enter }) => ({
  key: String(number),
  name: words.seasonNamed(number),
  state: words.dayOfSeason("12", "50"),
  entry,
});
const ONE = gameNamed(1);
const NOT_BEGUN = gameNamed(5, null);
const FIVE = [ONE, gameNamed(2), gameNamed(3), gameNamed(4), NOT_BEGUN];

const FACTS: IslandsFacts = {
  games: { frontier: [ONE], blitz: [], eternum: [] },
  picked: ONE,
  pick,
  failure: null,
  purse: { lords: "99.9K", fragments: "99.9K" },
  ways: WAYS,
};

const SIGN_SHARES = {
  phone: { eternum: [0.26, 0.24], blitz: [0.75, 0.4], frontier: [0.5, 0.85] },
  desktop: { eternum: [0.5, 0.38], blitz: [0.82, 0.65], frontier: [0.17, 0.66] },
} as const;
const signsOverIslands: IslandsPlace["signAt"] = (island, { width, height, phone }) => {
  const [across, down] = SIGN_SHARES[phone ? "phone" : "desktop"][island];
  return [across * width, down * height];
};

const stand = (facts: Partial<IslandsFacts>, screen: (typeof SIZES)[number] = SIZES[1]) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => islandsScreen({ ...FACTS, ...facts }, screen, signsOverIslands));
};
const rows = () => [...surface.querySelectorAll<HTMLButtonElement>("[data-row]")];
const saying = (word: string) =>
  [...surface.querySelectorAll<HTMLButtonElement>("button")].find(({ textContent }) => textContent === word);

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});
afterEach(() => {
  view.dispose();
  surface.remove();
  vi.clearAllMocks();
});

const GAMES = {
  "one game": { games: FACTS.games, picked: ONE },
  "five games": { games: { ...FACTS.games!, frontier: FIVE }, picked: FIVE[2]! },
  "Blitz open too": { games: { ...FACTS.games!, blitz: [gameNamed(9)] }, picked: ONE },
};
it.each(SIZES.flatMap((screen) => Object.entries(GAMES).map(([name, facts]) => ({ ...screen, screen, name, facts }))))(
  "keeps every word whole and inside its frame at $width wide with $name",
  ({ screen, facts }) => {
    stand(facts, screen);
    expect(surface.textContent).toContain(frontier);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  },
);

it("lists every game with its state, the picked one lit, and a press picks another without entering", () => {
  stand(GAMES["five games"]);
  expect(rows().map(({ textContent }) => textContent)).toEqual(FIVE.map(({ name, state }) => `${name}${state}`));
  expect(rows().map((row) => row.getAttribute("aria-pressed"))).toEqual(["false", "false", "true", "false", "false"]);
  rows()[3]!.click();
  expect(pick.mock.calls).toEqual([["4"]]);
  expect(enter).not.toHaveBeenCalled();
});

it("enters the picked game with its one button, which takes no press before that game begins", () => {
  stand({});
  saying(words.app.enter)!.click();
  expect(enter).toHaveBeenCalledOnce();
  stand({ ...GAMES["five games"], picked: NOT_BEGUN });
  expect(saying(words.app.enter)!.disabled).toBe(true);
});

it("says an island without a game is closed, and gives it nothing to press", () => {
  stand({});
  expect(surface.textContent).toContain(`${blitz}${CLOSED}`);
  expect(surface.textContent).toContain(`${eternum}${CLOSED}`);
  expect(surface.textContent).not.toContain(`${frontier}${CLOSED}`);
  expect(rows()).toHaveLength(1);
});

it("shows only that it loads while its games are read: no island, no game, no button to enter", () => {
  stand({ games: null, picked: null });
  expect(surface.querySelectorAll('[role="status"]')).toHaveLength(1);
  expect(rows()).toHaveLength(0);
  expect(saying(words.app.enter)).toBeUndefined();
  expect(surface.textContent).not.toContain(CLOSED);
  expect([...surface.querySelectorAll("nav a, [role=navigation] a")].map((door) => door.getAttribute("href"))).toEqual(
    Object.values(WAYS.doors).map(({ href }) => href),
  );
});

it.each(SIZES)("leads back home from its own name, at $width wide", (screen) => {
  stand({}, screen);
  const title = surface.querySelector("h1")!;
  expect(title.textContent).toBe(words.launcherHome.games);
  title.closest("a")!.click();
  expect(WAYS.follow.mock.calls).toEqual([["/"]]);
});

const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];

const boxesOf = (facts: Partial<IslandsFacts>, screen: PlaceScreen): UiPlaced[] => {
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const drawn = islandsScreen({ ...FACTS, ...facts }, screen, signsOverIslands);
  return everyBox(layout.place(drawn, 0, 0, screen.width, screen.height));
};
const boxKeyed = (boxes: UiPlaced[], key: string) => boxes.find(({ node }) => node.key === key)!;

it.each(SIZES)("keeps its list of games above the bar at $width wide", (screen) => {
  const boxes = boxesOf(GAMES["five games"], screen);
  const list = boxes.find(({ node }) => node.kind === "box" && node.scroll !== undefined)!;
  const bar = boxes.find(({ node }) => node.element?.attributes?.role === "navigation")!;
  expect(list.y + list.height).toBeLessThanOrEqual(bar.y);
});

const UNREAD = { failure: { line: failureLine("results"), retry: vi.fn() } };

it.each([...SIZES, { width: 360, height: 590, phone: true }])(
  "stands a failed read whole on the page and clear of the islands' names at $width by $height",
  (screen) => {
    const boxes = boxesOf(UNREAD, screen);
    const plate = boxKeyed(boxes, "failure");
    const inside = everyBox(plate);
    expect(Math.min(...inside.map(({ x }) => x))).toBeGreaterThan(0);
    expect(Math.max(...inside.map(({ x, width }) => x + width))).toBeLessThan(screen.width);
    for (const island of ["eternum", "blitz"])
      expect(boxKeyed(boxes, island).y).toBeGreaterThanOrEqual(plate.y + plate.height);
  },
);
