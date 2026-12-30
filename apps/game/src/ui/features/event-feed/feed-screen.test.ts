import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { picturesOf } from "@/testing/game-interface";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { aspects, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { feedSheet, type FeedView } from "./feed-screen";
import type { ToldPart, ToldStory } from "./told-stories";

const NOW = 1_792_948_877;
const PHONE = { width: 390, height: 440, look: hudLook("frontier", true) };
const DESKTOP = { width: 384, height: 700, look: hudLook("frontier", false) };
const FIGHT: ToldPart[] = [
  { name: "djizus", aspect: 1, mine: false },
  " attacked ",
  { picture: "beast-golem" },
  "Runegrasp",
];

const told = (id: string, given: Partial<ToldStory> = {}): ToldStory => ({
  story: { id, story: "BattleEvent", timestampMs: (NOW - 120) * 1_000 } as unknown as ProcessedStoryEvent,
  parts: FIGHT,
  outcome: { word: sharedWords.armyLost, tone: "bad" },
  own: false,
  reward: undefined,
  open: null,
  ...given,
});
const viewOf = (given: Partial<FeedView> = {}): FeedView => ({
  stories: [told("fight")],
  failed: null,
  lens: null,
  now: NOW,
  desktop: false,
  close: () => {},
  ...given,
});

let surface: HTMLElement;
let view: UiView;
beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, kitOf(PHONE.look).viewStyle);
});
afterEach(() => {
  view.dispose();
  surface.remove();
});
const show = (feed: FeedView, space = PHONE) => view.show(() => column([feedSheet(feed, space)], space));
const lines = () => [...surface.querySelectorAll<HTMLElement>("[data-feed-line]")];

const inkOf = (node: UiNode, word: string): UiColor | undefined => {
  if (node.kind === "text") return node.text.trim() === word ? node.color : undefined;
  if (node.kind !== "box" && node.kind !== "rows") return undefined;
  const within = node.kind === "rows" ? Array.from({ length: node.count }, (_, at) => node.rowAt(at)) : node.children;
  for (const child of within) {
    const ink = inkOf(child, word);
    if (ink) return ink;
  }
  return undefined;
};

it("tells a phone what happened and how long ago, the outcome whole", () => {
  show(viewOf());
  expect(lines()[0]!.querySelector("p")!.textContent).toBe("djizus attacked Runegrasp");
  expect(lines()[0]!.textContent).toContain(sharedWords.armyLost);
  expect(lines()[0]!.textContent).toContain("2m");
  expect(lines()[0]!.querySelector('[data-icon="beast-golem"]')).not.toBeNull();
});

it("inks a player in their Aspect and the player's own name green, the outcome in its own colour either way", () => {
  const { aspect, tone } = PHONE.look;
  const other = feedSheet(viewOf(), PHONE);
  expect([inkOf(other, "djizus"), inkOf(other, "attacked"), inkOf(other, sharedWords.armyLost)]).toEqual([
    aspect[1],
    tone.ink,
    tone.bad,
  ]);
  const own = feedSheet(
    viewOf({
      stories: [told("mine", { own: true, parts: [{ name: "djizus", aspect: 1, mine: true }, ...FIGHT.slice(1)] })],
    }),
    PHONE,
  );
  expect([inkOf(own, "djizus"), inkOf(own, "attacked"), inkOf(own, sharedWords.armyLost)]).toEqual([
    tone.good,
    tone.ink,
    tone.bad,
  ]);
});

it("opens the place of a story that has one, and offers no press on one that has none", () => {
  const open = vi.fn();
  show(viewOf({ stories: [told("near", { open }), told("gone")] }));
  const [near, gone] = lines();
  expect([near!.localName, gone!.localName]).toEqual(["button", "div"]);
  near!.click();
  expect(open).toHaveBeenCalledOnce();
});

it("parts the stories by day, today's first, so a time of yesterday never reads as today's", () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 5, 10) });
  const happened = (id: string, at: Date) =>
    told(id, { story: { id, story: "BattleEvent", timestampMs: at.getTime() } as unknown as ProcessedStoryEvent });
  const stories = [
    happened("now", new Date(2026, 11, 24, 4, 0)),
    happened("late", new Date(2026, 11, 23, 23, 8)),
    happened("noon", new Date(2026, 11, 23, 11, 8)),
  ];
  show(viewOf({ stories, desktop: true }), DESKTOP);
  vi.useRealTimers();
  const read = surface.querySelector("[data-kit-sheet]")!.textContent!;
  const places = [words.todayWord, "04:00", words.yesterday, "23:08", "11:08"].map((each) => read.indexOf(each));
  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((one, other) => one - other));
});

it("writes what a story paid at its end", () => {
  show(viewOf({ stories: [told("paid", { reward: { amountText: "+647", icon: "essence", name: "Essence" } })] }));
  expect(surface.querySelector("[data-feed-reward]")!.textContent).toContain("+647");
});

it("keeps the sheet within its room however many stories it tells, drawing only those in sight", () => {
  const stories = Array.from({ length: 100 }, (_, index) => told(`story-${index}`));
  for (const space of [PHONE, DESKTOP]) {
    show(viewOf({ stories, desktop: space === DESKTOP }), space);
    const sheet = surface.querySelector<HTMLElement>("[data-kit-sheet]")!;
    expect(parseFloat(sheet.style.height)).toBeLessThanOrEqual(space.height);
    expect(lines().length).toBeGreaterThan(3);
    expect(lines().length).toBeLessThan(40);
  }
});

it("offers every Aspect's stories beside all of them, and tells which was asked for", () => {
  const choose = vi.fn();
  show(viewOf({ lens: { chosen: "all", choose } }));
  const lenses = [...surface.querySelectorAll<HTMLElement>('[role="tab"]')];
  const named = [words.events.feedAll, ...aspects.map(({ name }) => name)];
  expect(lenses.map((lens, at) => lens.textContent!.startsWith(named[at]!))).toEqual(named.map(() => true));
  expect(lenses.map((lens) => lens.getAttribute("aria-selected"))).toEqual(["true", ...aspects.map(() => "false")]);
  lenses.at(-1)!.click();
  const selected = aspects.at(-1)!;
  expect(choose).toHaveBeenCalledWith(selected.id);
  const filtered = feedSheet(viewOf({ lens: { chosen: selected.id, choose } }), PHONE);
  expect(picturesOf(filtered)).toContain(iconUrl(aspectMeaning(selected.id)));
  show(viewOf({ lens: { chosen: selected.id, choose } }));
  expect(surface.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
    selected.name + words.events.feedAspectTip(selected.name),
  );
});

it("says so when nothing happened yet, and offers another try when the stories could not be read", () => {
  show(viewOf({ stories: [] }));
  expect(surface.textContent).toContain(words.events.nothingYet);
  const retry = vi.fn();
  show(viewOf({ stories: [], failed: { retry } }));
  expect(surface.textContent).toContain(words.events.failed);
  [...surface.querySelectorAll("button")].find((button) => button.textContent!.includes(words.tryAgain))!.click();
  expect(retry).toHaveBeenCalledOnce();
});
