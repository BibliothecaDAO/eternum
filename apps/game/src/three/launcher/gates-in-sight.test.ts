import { beforeAll, expect, it } from "vitest";

import { type GamesAtTheGates, gamesScreen, type OpenGame } from "@/launcher/games/games-screen";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import type { UiBox, UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { gateSignAt } from "./game-gates";
import type { PlaceScreen } from "./place";

beforeAll(giveTestPageAnInterfaceSurface);

const season = (number: number): OpenGame => ({
  key: String(number),
  name: words.seasonNamed(number),
  state: words.dayOfSeason("12", "50"),
  sign: words.seasonNamed(number),
  isOpen: true,
  entry: { word: words.app.enter, press: () => {} },
});
const [ONE, TWO] = [season(1), season(2)];

const factsOf = (frontier: readonly OpenGame[]): GamesAtTheGates => ({
  hasLanded: true,
  games: { frontier, blitz: [], eternum: [] },
  picked: ONE,
  pick: () => {},
  percentEntered: null,
  failure: null,
  purse: null,
  ways: WAYS,
});

const signAndEnterIn = (node: UiNode): UiBox | null => {
  if (!("children" in node)) return null;
  if (node.key === "middle") return node;
  return node.children.reduce<UiBox | null>((found, child) => found ?? signAndEnterIn(child), null);
};

const rowAt = (facts: GamesAtTheGates, screen: PlaceScreen, lifted: number): number => {
  const page = gamesScreen(facts, screen, (game, whole) => {
    const [x, y] = gateSignAt("phone", game, whole);
    return [x, y - lifted];
  });
  return signAndEnterIn(page)!.offset![1];
};

it.each(
  [590, 640, 664, 700, 740, 800, 844].flatMap((height) => [
    { height, said: "one season", open: [ONE] },
    { height, said: "two seasons", open: [ONE, TWO] },
  ]),
)("hangs the sign where the middle gate holds it on a phone $height tall, with $said open", ({ height, open }) => {
  const screen = { width: 360, height, phone: true };
  const facts = factsOf(open);
  expect(rowAt(facts, screen, 0) - rowAt(facts, screen, 1)).toBeCloseTo(1);
});
