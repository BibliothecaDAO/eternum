import { sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import type { IslandsPlace } from "@/three/launcher/islands";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

import { type IslandGame, type IslandsFacts, islandsScreen } from "./islands-screen";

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
  enter: { word: words.app.enter, note: islands.youAre(frontier, 12), press: enter },
  failure: null,
  purse: { lords: "320", fragments: "1.2K" },
  open: vi.fn(),
};
const stand = (
  facts: Partial<IslandsFacts>,
  screen: (typeof SIZES)[number] = SIZES[1],
  signAt: IslandsPlace["signAt"] = () => [180, 300],
) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => islandsScreen({ ...FACTS, ...facts }, screen, signAt));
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

const SIGN_SHARES = {
  phone: { eternum: [0.26, 0.24], blitz: [0.75, 0.4], frontier: [0.5, 0.85] },
  desktop: { eternum: [0.5, 0.38], blitz: [0.82, 0.65], frontier: [0.17, 0.66] },
} as const;
const signsOverIslands: IslandsPlace["signAt"] = (island, { width, height, phone }) => {
  const [across, down] = SIGN_SHARES[phone ? "phone" : "desktop"][island];
  return [across * width, down * height];
};

const edges = ({ style }: HTMLElement) => {
  const [left, top, width, height] = [style.left, style.top, style.width, style.height].map(parseFloat);
  return { left: left!, top: top!, right: left! + width!, foot: top! + height! };
};

const gameNamed = (number: number, entry: IslandGame["entry"] = { word: words.app.enter, press: enter }) => ({
  key: String(number),
  name: words.seasonNamed(number),
  state: words.dayOfSeason("12", "50"),
  entry,
});

it.each(SIZES)("stands five games on their island, each with its name, state and own Enter, at $width wide", (size) => {
  const games = [1, 2, 3, 4].map((number) => gameNamed(number));
  stand(
    { signs: { ...FACTS.signs, frontier: { games: [...games, gameNamed(5, null)] } }, enter: null },
    size,
    signsOverIslands,
  );
  const rows = [...surface.querySelectorAll<HTMLElement>("[data-row]")];
  expect(rows.map(({ textContent }) => textContent)).toEqual(
    [1, 2, 3, 4, 5].map((number) => `${words.seasonNamed(number)}${words.dayOfSeason("12", "50")}`),
  );
  const enters = buttons().filter((each) => each.getAttribute("aria-label")?.startsWith(`${words.app.enter}, `));
  expect(enters.map((each) => each.disabled)).toEqual([false, false, false, false, true]);
  pressLabelled(`${words.app.enter}, ${words.seasonNamed(3)}`);
  expect(enter).toHaveBeenCalledOnce();
  const plate = edges(surface.querySelector<HTMLElement>(`section[aria-label="${frontier}"]`)!);
  const blitzSign = edges(buttons().find((each) => each.getAttribute("aria-label")?.startsWith(blitz))!);
  expect(plate.foot).toBeLessThanOrEqual(size.height);
  expect(plate.right).toBeLessThanOrEqual(size.width);
  expect(plate.top >= blitzSign.foot || plate.right <= blitzSign.left).toBe(true);
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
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
