import { aspectName, formatDuration, formatExact } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import type { RosterRow } from "@/launcher/season/season-screen";
import { raceClock, racePace } from "@/shell/season-tab/race-pace";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";

import { facesInForce } from "../day/boon-face";
import type { AspectCardData } from "./aspect-status-model";
import { seasonPage, type SeasonPageView } from "./season-page-screen";

const FINISH = 10_000;
const CARDS: AspectCardData[] = [
  { aspectId: 2, height: 6_400, altar: { charge: 0, threshold: 1_000 }, own: false, effects: [] },
  {
    aspectId: 1,
    height: 5_200,
    altar: { charge: 300, threshold: 1_000 },
    own: true,
    effects: facesInForce({ boon: "Traveller", banes: [{ kind: "Worker" }] }),
  },
  { aspectId: 3, height: 2_800, altar: { charge: 0, threshold: 1_000 }, own: false, effects: [] },
  { aspectId: 4, height: 900, altar: null, own: false, effects: [] },
].map((card) => ({ ...card, finishHeight: FINISH, members: 2 }) as AspectCardData);

const rosterRow = (rank: number, glory: string, over: Partial<RosterRow> = {}): RosterRow => ({
  key: `home-${rank}`,
  rank,
  aspect: 1,
  owner: `0x${rank}`,
  own: false,
  gloryRank: undefined,
  figure: { value: glory, label: words.aspectPage.glory },
  face: { name: `Lord${rank}`, state: "named", portraitUrl: null },
  ...over,
});

type Race = Extract<SeasonPageView, { state: "race" }>;
const raceOf = (over: Partial<Race> = {}): Race => ({
  state: "race",
  cards: CARDS,
  result: null,
  board: 0,
  roster: {
    state: "ready",
    players: 2,
    empty: words.season.boardEmpty,
    rows: [rosterRow(1, "3,750"), rosterRow(2, "1,250", { own: true })],
  },
  unnamed: null,
  goToDeep: undefined,
  ...over,
});

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const draw = (view: SeasonPageView, { width = 390 } = {}) => {
  giveTestPageAnInterfaceSurface();
  const look = hudLook("frontier", width < 600);
  const pressed = { close: vi.fn(), chooseBoard: vi.fn() };
  const drawn = drawPart(look, seasonPage(view, pressed, { look, width, height: 4_000 }));
  clear = drawn.clear;
  const button = (name: string) =>
    [...drawn.surface.querySelectorAll<HTMLElement>("button")].find(
      (each) => (each.getAttribute("aria-label") ?? each.textContent) === name,
    );
  return { surface: drawn.surface, button, pressed };
};

it.each([
  [900, 4, false, false],
  [899, 4.1, true, false],
  [450, 8, true, false],
  [449, 8.1, false, true],
] as const)("shows what the leader needs with %i minutes left", (minutes, rate, expanded, mist) => {
  const secondsLeft = minutes * 60;
  const { surface } = draw(
    raceOf({
      clock: raceClock({ start_main_at: 0, scheduled_end_at: secondsLeft }, 0, false, 1),
      cards: CARDS.toReversed(),
    }),
  );
  expect(surface.textContent).toContain(words.topBar.timeLeft(formatDuration(secondsLeft)));
  expect(surface.textContent).toContain(words.seasonBoard.pace(rate));
  expect(surface.textContent?.includes(words.seasonBoard.expansion(2))).toBe(expanded);
  expect(surface.textContent?.includes(words.seasonBoard.mist(8))).toBe(mist);
});

it.each([360, 768])("draws every Aspect's height, altar and effects in the race's order at %i wide", (width) => {
  const { surface } = draw(raceOf(), { width });
  expect(surface.textContent).toContain(words.seasonBoard.leads(aspectName(2)));
  const cards = [...surface.querySelectorAll<HTMLElement>("[data-aspect-id]")];
  expect(cards.map((card) => Number(card.dataset.aspectId))).toEqual([2, 1, 3, 4]);
  expect(cards.map((card) => card.hasAttribute("data-own"))).toEqual([false, true, false, false]);
  nonEmpty(cards).forEach((card, index) => {
    const { aspectId, height, altar, effects } = CARDS[index]!;
    expect(card.getAttribute("aria-label")).toBe(`${aspectName(aspectId)}, ${words.aspectPage.height(height, FINISH)}`);
    expect(card.textContent).toContain(formatExact(height));
    const named = (label: string) => card.querySelector(`[aria-label="${label}"]`) !== null;
    if (altar) expect(named(words.seasonBoard.altarLine(altar.charge, altar.threshold))).toBe(true);
    expect(effects?.map(({ name }) => named(name))).toEqual(effects?.map(() => true));
  });
});

it("ranks the Aspects in rows on a phone, a tie sharing its place", () => {
  const level = CARDS.map((card) => (card.aspectId === 3 ? { ...card, height: CARDS[1]!.height } : card));
  const { surface } = draw(raceOf({ cards: level }), { width: 360 });
  const rows = [...surface.querySelectorAll<HTMLElement>("[data-aspect-id]")];
  expect(rows.map((row) => row.textContent!.match(/^\d/)?.[0])).toEqual(["1", "2", "2", "4"]);
});

it("names no leader when the race is level", () => {
  const { surface } = draw(raceOf({ cards: CARDS.map((card) => ({ ...card, height: 100 })) }));
  expect(surface.querySelector("[data-season-board]")?.getAttribute("aria-label")).toBe(words.seasonBoard.phoneTitle);
  for (const { aspectId } of nonEmpty(CARDS))
    expect(surface.textContent).not.toContain(words.seasonBoard.leads(aspectName(aspectId)));
});

it("gives an Aspect that has built nothing no place", () => {
  const started = CARDS.map((card) => (card.aspectId === 2 ? card : { ...card, height: 0 }));
  const { surface } = draw(raceOf({ cards: started }), { width: 360 });
  const rows = [...surface.querySelectorAll<HTMLElement>("[data-aspect-id]")];
  expect(rows.map((row) => row.textContent!.match(/^\d/)?.[0])).toEqual(["1", undefined, undefined, undefined]);
});

it.each([390, 360])("gives the four rows' bars one width at %ipx, whatever stands after them", (width) => {
  const { surface } = draw(raceOf(), { width });
  const bars = [...surface.querySelectorAll<HTMLElement>('[data-aspect-id] [role="meter"]')];
  const widths = bars.map(({ style }) => parseFloat(style.width));
  expect(widths).toHaveLength(4);
  expect(widths[0]).toBeGreaterThan(80);
  expect(new Set(widths).size).toBe(1);
});

it("lists each player with their Glory and visits a rival from their row, never the player themself", () => {
  const visit = vi.fn();
  const roster = raceOf().roster as Extract<Race["roster"], { state: "ready" }>;
  const { surface } = draw(
    raceOf({
      roster: { ...roster, rows: [rosterRow(1, "3,750", { open: visit }), rosterRow(2, "1,250", { own: true })] },
    }),
  );
  const board = surface.querySelector<HTMLElement>("[data-roster]")!;
  expect(board.textContent).toContain("3,750");
  expect(board.textContent).toContain("1,250");
  const rows = [...board.querySelectorAll<HTMLElement>("ol button")];
  expect(rows).toHaveLength(1);
  rows[0]!.click();
  expect(visit).toHaveBeenCalledTimes(1);
});

it("leads to the Deep from its foot, and tells no news of the game itself", () => {
  const go = vi.fn();
  const { button } = draw(raceOf({ goToDeep: { go } }));
  expect(button(words.app.whatsNew)).toBeUndefined();
  button(words.aspectPage.goToDeep)!.click();
  expect(go).toHaveBeenCalledTimes(1);
});

it("says why the Deep is closed and offers its fix in the place of the way there", () => {
  const onFix = vi.fn();
  const line = words.aspectPage.deepOpensAt("Spire III");
  const { surface, button } = draw(
    raceOf({ goToDeep: { refused: { reason: { kind: "failed", line }, fix: { word: words.research, onFix } } } }),
  );
  expect(surface.textContent).toContain(line);
  expect(button(words.aspectPage.goToDeep)).toBeUndefined();
  button(words.research)!.click();
  expect(onFix).toHaveBeenCalledTimes(1);
});

it("keeps the players it can name and offers Try again for the names it could not read", () => {
  const retry = vi.fn();
  const { surface, button } = draw(raceOf({ unnamed: { count: 1, names: { retry } } }));
  expect(surface.querySelector("[data-roster]")!.textContent).toContain("Lord1");
  button(words.tryAgain)!.click();
  expect(retry).toHaveBeenCalledTimes(1);
});

it.each([
  [aspectName(2), words.aspectPage.won(aspectName(2))],
  [null, words.aspectPage.noFinisher],
])("says how an ended race ended, won by %s", (winner, line) => {
  expect(draw(raceOf({ result: { winner } })).surface.textContent).toContain(line);
});

it.each([
  ["failed", words.seasonError],
  ["none", words.seasonBoard.noRace],
] as const)("stands a line in for a board that is %s, with no race drawn", (state, line) => {
  const { surface } = draw({ state });
  expect(surface.textContent).toContain(line);
  expect(surface.querySelector("[data-aspect-id]")).toBeNull();
});

it("counts only the active race", () => {
  const schedule = { start_main_at: 100, scheduled_end_at: 200 };
  expect(raceClock(schedule, 99, false, 1)).toBeUndefined();
  expect(raceClock(schedule, 100, false, 1)).toEqual({ secondsLeft: 100, tickSeconds: 60 });
  expect(raceClock(schedule, 101, true, 1)).toBeUndefined();
  expect(raceClock(schedule, 200, false, 1)).toBeUndefined();
});

it.each([
  [4, 15, 16, 32],
  [12, 5, 48, 96],
] as const)("uses the Archive rates at %ix speed", (scale, tickSeconds, first, last) => {
  const pace = (seconds: number) => {
    const clock = raceClock({ start_main_at: 0, scheduled_end_at: seconds }, 0, false, scale);
    expect(clock).toEqual({ secondsLeft: seconds, tickSeconds });
    return racePace(CARDS, clock);
  };
  const atRate = (rate: number) => (3600 * 60) / rate;
  expect(pace(atRate(first))).toEqual([
    [words.topBar.timeLeft(formatDuration(atRate(first))), words.seasonBoard.pace(first)].join(" · "),
  ]);
  expect(pace(atRate(first) - 1)[1]).toBe(words.seasonBoard.expansion(2));
  expect(pace(atRate(last))[1]).toBe(words.seasonBoard.expansion(2));
  expect(pace(atRate(last) - 1)[1]).toBe(words.seasonBoard.mist(last));
});
