import { beforeEach, expect, it, vi } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { stoodAt } from "@/testing/stood-at";
import { BIG_BUTTON_FACE } from "@/tokens";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiBox, UiNode } from "../ui-node";

const LOOK = APP_LOOK;
const { placeBar } = kitOf(LOOK);
beforeEach(giveTestPageAnInterfaceSurface);

const doorTo = (word: string) => ({ word, iconUrl: `/${word}.webp`, href: `/${word}` });
const BEFORE = [doorTo("near"), { ...doorTo("far"), news: "Fresh" }] as const;
const AFTER = [doorTo("up"), { ...doorTo("down"), count: 7 }] as const;
const LIT = [{ ...AFTER[0], isOpen: true }, AFTER[1]] as const;
const SCREENS = [
  { width: 360, phone: true },
  { width: 390, phone: true },
  { width: 1024, phone: false },
  { width: 1440, phone: false },
];

const drawBar = (screen: (typeof SCREENS)[number], after: typeof AFTER | typeof LIT = AFTER) => {
  const [open, press] = [vi.fn(), vi.fn()];
  const middle = { word: "Begin the season", press };
  const bar = placeBar({ label: "Ways", middle, before: BEFORE, after, open }, screen);
  const { surface, clear } = drawPart(LOOK, bar);
  const links = [...surface.querySelectorAll<HTMLElement>("a")];
  return { bar, open, press, surface, clear, links };
};

it.each(SCREENS)("keeps every word and sign inside its own piece at $width wide", (screen) => {
  const { bar, surface, clear } = drawBar(screen);
  expect(bar.width).toBeLessThanOrEqual(screen.width);
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  clear();
});

it.each(SCREENS)("keeps every count on the screen at $width wide", (screen) => {
  const { bar, clear } = drawBar(screen);
  const boxes = bar.children.filter((child): child is UiBox => Boolean(child) && (child as UiBox).kind === "box");
  const signs = boxes.filter(({ key }) => key?.startsWith("mark-"));
  const margin = (screen.width - bar.width!) / 2;
  for (const { offset, width } of nonEmpty(signs)) {
    expect(margin + offset![0]).toBeGreaterThanOrEqual(0);
    expect(margin + offset![0] + width!).toBeLessThanOrEqual(screen.width);
  }
  clear();
});

it("opens each place by its own door, in the order they stand, and says how many wait and what is new", () => {
  const { links, open, press, surface, clear } = drawBar(SCREENS[1]!);
  for (const link of nonEmpty(links)) link.click();
  expect(open.mock.calls).toEqual([["/near"], ["/far"], ["/up"], ["/down"]]);
  expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(["near", "far, Fresh", "up", "down, 7"]);
  surface.querySelector("button")!.click();
  expect(press).toHaveBeenCalledOnce();
  clear();
});

it.each(SCREENS)("lets a press beside its middle sign through to the page behind, at $width wide", (screen) => {
  const { surface, clear } = drawBar(screen);
  const bar = surface.querySelector<HTMLElement>('[role="navigation"]')!;
  expect(bar.style.pointerEvents).toBe("none");
  expect(nonEmpty([...bar.children] as HTMLElement[]).map(({ style }) => style.pointerEvents)).not.toContain("none");
  clear();
});

const partsOf = (node: UiNode): UiNode[] =>
  node.kind === "box" ? [node, ...node.children.flatMap((child) => (child ? partsOf(child) : []))] : [node];
const lettersOf = (bar: UiBox, word: string) =>
  partsOf(bar).flatMap((part) => (part.kind === "text" && part.text === word ? [part.style] : []))[0]!;
const picturesIn = (bar: UiBox) => partsOf(bar).filter(({ kind }) => kind === "image");

it.each(SCREENS)(
  "leads home by a smaller word alone, in a tile as wide as the one that starts and lower, its doors in place, at $width wide",
  (screen) => {
    const stands = (leadsBack: boolean) => {
      const press = vi.fn();
      const middle = { word: "Back", press, leadsBack };
      const bar = placeBar({ label: "Ways", middle, before: BEFORE, after: AFTER, open: vi.fn() }, screen);
      const { surface, clear } = drawPart(LOOK, bar);
      const tile = surface.querySelector("button")!;
      tile.click();
      expect(press).toHaveBeenCalledOnce();
      expect(tile.textContent).toBe("Back");
      expect(picturesIn(bar)).toHaveLength(BEFORE.length + AFTER.length);
      const fromBarFoot = (part: HTMLElement) => {
        const { left, right, top, foot } = stoodAt(part);
        return { left, right, top: top - bar.height!, foot: foot - bar.height! };
      };
      const doors = nonEmpty([...surface.querySelectorAll<HTMLElement>("a")]).map(fromBarFoot);
      const stood = { doors, tile: fromBarFoot(tile), letters: lettersOf(bar, "Back") };
      clear();
      return stood;
    };
    const [home, start] = [stands(true), stands(false)];
    expect(home.doors).toEqual(start.doors);
    expect([home.letters.family, start.letters.family]).toEqual([BIG_BUTTON_FACE, BIG_BUTTON_FACE]);
    expect(home.letters.size).toBeLessThan(start.letters.size);
    expect([home.tile.left, home.tile.right]).toEqual([start.tile.left, start.tile.right]);
    expect(home.tile.top).toBeGreaterThan(start.tile.top);
    expect(home.tile.foot).toBeLessThan(start.tile.foot);
  },
);

it("marks the place the player stands in, and none at Home", () => {
  const standing = (after?: typeof LIT) => {
    const { links, clear } = drawBar(SCREENS[3]!, after);
    const marked = links
      .filter((link) => link.getAttribute("aria-current") === "page")
      .map((link) => link.getAttribute("href"));
    clear();
    return marked;
  };
  expect([standing(LIT), standing()]).toEqual([["/up"], []]);
});

it.each(SCREENS)(
  "breaks a long middle word at its hyphen rather than write it too small to read, at $width wide",
  (screen) => {
    const middle = { word: "Farther-shorelines", press: () => {} };
    const { surface, clear } = drawPart(
      LOOK,
      placeBar({ label: "Ways", middle, before: BEFORE, after: AFTER, open: () => {} }, screen),
    );
    const button = surface.querySelector("button")!;
    const lines = [...button.querySelectorAll("span")].map((line) => line.textContent);
    expect(lines).toEqual(screen.phone ? ["Farther-", "shorelines"] : ["Farther-shorelines"]);
    expect(button.getAttribute("aria-label")).toBe("Farther-shorelines");
    clear();
  },
);
