import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { UiView } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";
import { aspects } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { feedSheet, type FeedView } from "./feed-screen";
import type { ToldPart, ToldStory } from "./told-stories";

const NOW = 1_792_948_877;
const PHONE = { width: 390, height: 440, look: hudLook("frontier", true) };
const DESKTOP = { width: 384, height: 700, look: hudLook("frontier", false) };
const FIGHT: ToldPart[] = [
  { name: "djizus", aspect: 1 },
  " attacked ",
  { picture: "beast-golem" },
  "Runegrasp",
  { outcome: " · Army lost", tone: "bad" },
];

const told = (id: string, given: Partial<ToldStory> = {}): ToldStory => ({
  story: { id, story: "BattleEvent", timestampMs: (NOW - 120) * 1_000 } as unknown as ProcessedStoryEvent,
  parts: FIGHT,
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

const everyPlaced = (placed: UiPlaced): UiPlaced[] => [placed, ...placed.children.flatMap(everyPlaced)];

const inkOf = (node: UiNode, word: string): UiColor | undefined => {
  if (node.kind === "text") return node.text.trim() === word ? node.color : undefined;
  if (node.kind === "rows") return inkOf(node.rowAt(0), word);
  if (node.kind !== "box") return undefined;
  for (const child of node.children) {
    const ink = inkOf(child, word);
    if (ink) return ink;
  }
  return undefined;
};

it("tells a phone what happened and how long ago, the outcome whole", () => {
  show(viewOf());
  expect(lines()[0]!.querySelector("p")!.textContent).toBe("djizus attacked Runegrasp · Army lost");
  expect(lines()[0]!.textContent).toContain("2m");
  expect(lines()[0]!.querySelector('[data-icon="beast-golem"]')).not.toBeNull();
});

it("inks a player in their Aspect, and the player's own line in gold", () => {
  const { aspect, tone } = PHONE.look;
  const other = feedSheet(viewOf(), PHONE);
  expect([inkOf(other, "djizus"), inkOf(other, "attacked"), inkOf(other, "lost")]).toEqual([
    aspect[1],
    tone.ink,
    tone.bad,
  ]);
  const own = feedSheet(viewOf({ stories: [told("mine", { own: true })] }), PHONE);
  expect([inkOf(own, "djizus"), inkOf(own, "attacked"), inkOf(own, "lost")]).toEqual([aspect[1], tone.gold, tone.gold]);
});

it("opens the place of a story that has one, and offers no press on one that has none", () => {
  const open = vi.fn();
  show(viewOf({ stories: [told("near", { open }), told("gone")] }));
  const [near, gone] = lines();
  expect([near!.localName, gone!.localName]).toEqual(["button", "div"]);
  near!.click();
  expect(open).toHaveBeenCalledOnce();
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
  expect(lenses.map((lens) => lens.getAttribute("aria-selected"))).toEqual(["true", ...aspects.map(() => "false")]);
  lenses.at(-1)!.click();
  expect(choose).toHaveBeenCalledWith(aspects.at(-1)!.id);
});

it("keeps its title and close whole at every width, the filters on one row under them", () => {
  const lens = { chosen: "all" as const, choose: vi.fn() };
  for (const space of [{ ...PHONE, width: 344 }, PHONE, DESKTOP]) {
    const sheet = feedSheet(viewOf({ lens, desktop: space === DESKTOP }), space);
    const placed = everyPlaced(
      new UiLayout(
        () => ({ first: 0, held: null }),
        () => column([]),
      ).place(sheet, 0, 0, space.width, space.height),
    );
    const title = placed.find(({ node }) => node.kind === "text" && node.text === words.events.feed)!;
    expect(title.lines).toEqual([words.events.feed]);
    const close = placed.find(({ node }) => node.element?.label === words.close)!;
    expect(close.x + close.width).toBeLessThanOrEqual(space.width);
    const tabs = placed.filter(({ node }) => node.element?.attributes?.role === "tab");
    expect(tabs).toHaveLength(aspects.length + 1);
    expect(new Set(tabs.map(({ y }) => y)).size).toBe(1);
    expect(tabs[0]!.y).toBeGreaterThanOrEqual(close.y + close.height);
    expect(tabs.at(-1)!.x + tabs.at(-1)!.width).toBeLessThanOrEqual(space.width);
  }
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
