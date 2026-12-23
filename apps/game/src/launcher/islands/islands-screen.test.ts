import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import type { IslandsPlace } from "@/three/launcher/islands";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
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
  open: vi.fn(),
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
  view = new UiView(surface, VIEW_STYLE);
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
});
