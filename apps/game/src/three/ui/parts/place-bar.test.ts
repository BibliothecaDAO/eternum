import { beforeEach, expect, it, vi } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiBox } from "../ui-node";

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
  const play = { word: "Begin the season", press };
  const bar = placeBar({ label: "Ways", play, before: BEFORE, after, open }, screen);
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

it.each(SCREENS)(
  "hangs each sign half over its piece's top edge and clear of the screen's, at $width wide",
  (screen) => {
    const { bar, clear } = drawBar(screen);
    const boxes = bar.children.filter((child): child is UiBox => Boolean(child) && (child as UiBox).kind === "box");
    const named = (key: string) => boxes.find((box) => box.key === key)!;
    const [fresh, waiting] = [named("mark-far"), named("mark-down")];
    const railTop = named("rail").offset![1];
    expect([fresh, waiting].map(({ offset, height }) => offset![1] + height! / 2)).toEqual([railTop, railTop]);
    const rightOf = ({ offset, width }: UiBox) => offset![0] + width!;
    expect(rightOf(fresh)).toBeLessThan(named("play").offset![0]);
    expect(rightOf(waiting)).toBeGreaterThan(bar.width!);
    expect(rightOf(waiting) + (screen.width - bar.width!) / 2).toBeLessThan(screen.width);
    clear();
  },
);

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

it("greys a middle button that cannot be pressed, and keeps the four doors where they stand without one", () => {
  const press = vi.fn();
  const doors = { label: "Ways", before: BEFORE, after: AFTER, open: vi.fn() };
  const drawn = (play: Parameters<typeof placeBar>[0]["play"]) => {
    const { surface, clear } = drawPart(LOOK, placeBar({ ...doors, play }, SCREENS[1]!));
    const middle = surface.querySelector("button");
    middle?.click();
    const lefts = [...surface.querySelectorAll<HTMLElement>("a")].map(({ style }) => style.cssText);
    clear();
    return { middle: middle && [middle.getAttribute("aria-label"), middle.disabled], lefts };
  };
  const [open, shut, none] = [
    drawn({ word: "Begin", press }),
    drawn({ word: "Begin", press, disabled: true }),
    drawn(null),
  ];
  expect([open.middle, shut.middle, none.middle]).toEqual([["Begin", false], ["Begin", true], null]);
  expect(press).toHaveBeenCalledOnce();
  expect([shut.lefts, none.lefts]).toEqual([open.lefts, open.lefts]);
  expect(nonEmpty(open.lefts)).toHaveLength(4);
});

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
    const play = { word: "Farther-shorelines", press: () => {} };
    const { surface, clear } = drawPart(
      LOOK,
      placeBar({ label: "Ways", play, before: BEFORE, after: AFTER, open: () => {} }, screen),
    );
    const button = surface.querySelector("button")!;
    const lines = [...button.querySelectorAll("span")].map((line) => line.textContent);
    expect(lines).toEqual(screen.phone ? ["Farther-", "shorelines"] : ["Farther-shorelines"]);
    expect(button.getAttribute("aria-label")).toBe("Farther-shorelines");
    clear();
  },
);
