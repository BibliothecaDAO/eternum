import { expect, it, vi } from "vitest";

import { drawPart } from "@/testing/drawn-part";
import { nonEmpty } from "@/testing/non-empty";

import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";

const { placeBar } = kitOf(APP_LOOK);
const doorTo = (word: string) => ({ word, iconUrl: `/${word}.webp`, href: `/${word}` });
const BEFORE = [doorTo("near"), { ...doorTo("far"), line: "4th" }] as const;
const AFTER = [doorTo("up"), { ...doorTo("down"), count: 7 }] as const;
const SCREENS = [
  { width: 360, phone: true },
  { width: 390, phone: true },
  { width: 1024, phone: false },
  { width: 1440, phone: false },
];

const drawBar = (screen: (typeof SCREENS)[number], chosen: string | null = null) => {
  const [open, press] = [vi.fn(), vi.fn()];
  const play = { word: "Begin the season", press };
  const bar = placeBar({ label: "Ways", play, before: BEFORE, after: AFTER, chosen, open }, screen);
  const { surface, clear } = drawPart(APP_LOOK, bar);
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

it("opens each place by its own chevron, in the order they stand, and says how many wait", () => {
  const { links, open, press, surface, clear } = drawBar(SCREENS[1]!);
  for (const link of nonEmpty(links)) link.click();
  expect(open.mock.calls).toEqual([["/near"], ["/far"], ["/up"], ["/down"]]);
  expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(["near", "far", "up", "down, 7"]);
  surface.querySelector("button")!.click();
  expect(press).toHaveBeenCalledOnce();
  clear();
});

it("marks the place the player stands in, and none at Home", () => {
  const standing = (chosen: string | null) => {
    const { links, clear } = drawBar(SCREENS[3]!, chosen);
    const marked = links
      .filter((link) => link.getAttribute("aria-current") === "page")
      .map((link) => link.getAttribute("href"));
    clear();
    return marked;
  };
  expect([standing("/up"), standing(null)]).toEqual([["/up"], []]);
});
