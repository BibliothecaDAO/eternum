import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import type { GamesPlace } from "@/three/launcher/games";
import type { PlaceScreen } from "@/three/launcher/place";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import { type OpenGame, type GamesAtTheGates, type GamesFacts, gamesScreen } from "./games-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
] as const;
const { frontier, blitz, eternum } = sharedWords.gameModeNames;
const CLOSED = words.launcherGames.closed;

let view: UiView;
let surface: HTMLElement;
const pick = vi.fn();
const enter = vi.fn();

const gameNamed = (number: number, entry: OpenGame["entry"] = { word: words.app.enter, press: enter }) => ({
  key: String(number),
  name: words.seasonNamed(number),
  state: words.dayOfSeason("12", "50"),
  sign: `${words.seasonNamed(number)} · ${words.dayOfSeason("12", "50")}`,
  isOpen: entry !== null,
  entry,
});
const ONE = gameNamed(1);
const NOT_BEGUN = gameNamed(5, null);
const FIVE = [ONE, gameNamed(2), gameNamed(3), gameNamed(4), NOT_BEGUN];

const FACTS: GamesAtTheGates = {
  hasLanded: true,
  games: { frontier: [ONE], blitz: [], eternum: [] },
  picked: ONE,
  pick,
  failure: null,
  purse: { lords: 99_900n * 10n ** 18n, fragments: 99_900 },
  ways: WAYS,
};

const SIGNS = {
  phone: { frontier: [0.5, 0.76], blitz: [0.18, 0.29], eternum: [0.82, 0.29] },
  desktop: { frontier: [0.5, 0.74], blitz: [0.15, 0.52], eternum: [0.85, 0.52] },
} as const;
const signsUnderGates: GamesPlace["signAt"] = (game, { width, height, phone }) => {
  const [across, down] = SIGNS[phone ? "phone" : "desktop"][game];
  return [across * width, down * height];
};

const stand = (facts: Partial<GamesFacts>, screen: (typeof SIZES)[number] = SIZES[1]) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => gamesScreen({ ...FACTS, ...facts }, screen, signsUnderGates));
};
const arrow = (points: "left" | "right") => surface.querySelector<HTMLButtonElement>(`[data-step="${points}"]`);
const pickedShown = () => surface.querySelector("[data-stepped-to]")?.textContent;
const signSaying = (said: string) => surface.querySelector(`[aria-label="${said}"]`);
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
    expect(surface.textContent).toContain(facts.picked.name);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  },
);

it("shows the picked game with its state, and its arrows pick the games beside it without entering", () => {
  stand(GAMES["five games"]);
  expect(pickedShown()).toBe(`${FIVE[2]!.name}${FIVE[2]!.state}`);
  arrow("left")!.click();
  arrow("right")!.click();
  stand({ ...GAMES["five games"], picked: NOT_BEGUN });
  arrow("right")!.click();
  expect(pick.mock.calls).toEqual([["2"], ["4"], ["1"]]);
  expect(enter).not.toHaveBeenCalled();
});

it("distinguishes both directions when each arrow leads to the same game", () => {
  const other = gameNamed(2);
  stand({ games: { ...FACTS.games!, frontier: [ONE, other] } });
  for (const side of ["left", "right"] as const) {
    const control = arrow(side)!;
    expect(control.getAttribute("aria-label")).toBe(`${words.direction[side]}, ${other.name}, ${other.state}`);
    control.click();
  }
  expect(pick.mock.calls).toEqual([[other.key], [other.key]]);
  expect(enter).not.toHaveBeenCalled();
});

it("gives one game its sign alone, with no arrow to press", () => {
  stand({});
  expect(signSaying(`${frontier}, ${ONE.sign}`)?.textContent).toBe(ONE.sign);
  expect(arrow("left")).toBeNull();
});

it("picks Blitz from its own sign when it is open", () => {
  stand(GAMES["Blitz open too"]);
  (signSaying(`${blitz}, ${gameNamed(9).sign}`) as HTMLButtonElement).click();
  expect(pick.mock.calls).toEqual([["9"]]);
});

it("enters the picked game with its one button, which takes no press before that game begins", () => {
  stand({});
  saying(words.app.enter)!.click();
  expect(enter).toHaveBeenCalledOnce();
  stand({ ...GAMES["five games"], picked: NOT_BEGUN });
  expect(saying(words.app.enter)!.disabled).toBe(true);
});

it("says a gate without a game is closed, and gives it nothing to press", () => {
  stand({});
  const closed = [blitz, eternum, frontier].map((name) => signSaying(`${name}, ${CLOSED}`));
  expect(closed.map((sign) => sign?.tagName ?? null)).toEqual(["DIV", "DIV", null]);
});

it("shows only that it loads while its games are read, and still lets a player go Home", () => {
  stand({ games: null, picked: null });
  expect(surface.querySelectorAll('[role="status"]')).toHaveLength(1);
  expect(pickedShown()).toBeUndefined();
  expect(saying(words.app.enter)).toBeUndefined();
  expect(surface.textContent).not.toContain(CLOSED);
  const home = [...surface.querySelectorAll("a")].find(
    ({ textContent }) => textContent === words.launcherVictory.home,
  )!;
  home.click();
  expect(WAYS.follow.mock.calls).toEqual([[HOME_PATH]]);
});

const everyBox = (at: UiPlaced): UiPlaced[] => [at, ...at.children.flatMap(everyBox)];

const boxesOf = (facts: Partial<GamesFacts>, screen: PlaceScreen): UiPlaced[] => {
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const drawn = gamesScreen({ ...FACTS, ...facts }, screen, signsUnderGates);
  return everyBox(layout.place(drawn, 0, 0, screen.width, screen.height));
};
const boxKeyed = (boxes: UiPlaced[], key: string) => boxes.find(({ node }) => node.key === key)!;

it.each([...SIZES, { width: 360, height: 590, phone: true }])(
  "stands Enter under the sign of its game and above the bar at $width by $height",
  (screen) => {
    const boxes = boxesOf(GAMES["five games"], screen);
    const bar = boxes.find(({ node }) => node.element?.attributes?.role === "navigation")!;
    const [sign, button] = [boxKeyed(boxes, "sign-choice"), boxKeyed(boxes, "enter")];
    expect(button.y).toBeGreaterThanOrEqual(sign.y + sign.height);
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
  },
);

const UNREAD = { failure: { line: failureLine("results"), retry: vi.fn() } };

it.each([...SIZES, { width: 360, height: 590, phone: true }])(
  "stands a failed read whole on the page and clear of the side gates' signs at $width by $height",
  (screen) => {
    const boxes = boxesOf(UNREAD, screen);
    const plate = boxKeyed(boxes, "failure");
    const inside = everyBox(plate);
    expect(Math.min(...inside.map(({ x }) => x))).toBeGreaterThan(0);
    expect(Math.max(...inside.map(({ x, width }) => x + width))).toBeLessThan(screen.width);
    for (const game of ["eternum", "blitz"])
      expect(boxKeyed(boxes, `sign-${game}`).y).toBeGreaterThanOrEqual(plate.y + plate.height);
  },
);
