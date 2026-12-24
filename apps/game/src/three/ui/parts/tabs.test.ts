import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { UiLayout } from "../ui-layout";
import { APP_LOOK } from "../ui-look";
import { column, row } from "../ui-node";
import { textWidth } from "../ui-type";
import { UiView } from "../ui-view";
import type { TabsFace, TabsOptions } from "./tabs";

const { tabs } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: Partial<Pick<TabsOptions<string>, "choices" | "chosen" | "choose">> & TabsFace) =>
  view.show(() =>
    tabs({
      label: "Depths",
      chosen: "a",
      choose: () => {},
      choices: [
        { key: "a", label: "Surface" },
        { key: "b", label: "Veil", disabled: true },
        { key: "c", label: "Deep" },
      ],
      ...options,
    }),
  );

const tabOf = (word: string) =>
  [...surface.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (tab) => (tab.getAttribute("aria-label") ?? tab.textContent) === word,
  )!;

const pressKey = (word: string, key: string) =>
  tabOf(word).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

it.each([{ face: "plain" }, { face: "boxed" }, { face: "under", phone: true }] as const)(
  "chooses the tab pressed, and says which one stands: $face",
  (face) => {
    const choose = vi.fn();
    show({ choose, ...face });
    expect(tabOf("Surface").getAttribute("aria-selected")).toBe("true");
    expect(tabOf("Deep").getAttribute("aria-selected")).toBe("false");
    tabOf("Deep").click();
    expect(choose.mock.calls).toEqual([["c"]]);
  },
);

it("steps past a tab out of reach with the arrow keys, round the ends", () => {
  const choose = vi.fn();
  show({ choose });
  pressKey("Surface", "ArrowRight");
  pressKey("Surface", "ArrowLeft");
  pressKey("Deep", "Home");
  pressKey("Surface", "End");
  expect(choose.mock.calls).toEqual([["c"], ["c"], ["a"], ["c"]]);
});

it("cannot choose a tab out of reach", () => {
  const choose = vi.fn();
  show({ choose });
  tabOf("Veil").click();
  expect(tabOf("Veil").disabled).toBe(true);
  expect(choose).not.toHaveBeenCalled();
});

it("is entered by the keyboard at its first tab while none is chosen", () => {
  show({ chosen: null });
  expect(tabOf("Surface").tabIndex).toBe(0);
  expect(tabOf("Deep").tabIndex).toBe(-1);
});

it.each([
  { word: "Skins", widths: [108, 108, 108] },
  { word: "A longer word", widths: [100.5, 123, 100.5] },
])("shares the width among boxed tabs, never cutting one to do so: $word", ({ word, widths }) => {
  const line = tabs({
    label: "Places",
    face: "boxed",
    chosen: "a",
    choose: () => {},
    choices: [
      { key: "a", label: "A" },
      { key: "b", label: word, badge: { word: "3" } },
      { key: "c", label: "C" },
    ],
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(row([line], { width: 340 }), 0, 0, 340, 60);
  expect(placed.children[0]!.children.map(({ width }) => width)).toEqual(widths);
});

it("stands a picture over each word on one line of equal tabs beside a narrow one, the chosen one in its lit piece", () => {
  const line = tabs({
    label: "Boards",
    face: "under",
    phone: true,
    chosen: "b",
    choose: () => {},
    choices: ["a", "b", "c", "d", "e"].map((key) => ({
      key,
      label: key === "a" ? "All" : "Radiance",
      narrow: key === "a",
      iconUrl: "/i.png",
    })),
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(row([line], { width: 344 }), 0, 0, 344, 54);
  const { block } = APP_LOOK.surface;
  const all = 40;
  const across = (344 - 4 * 2 - all) / 4;
  expect(placed.children[0]!.children.map(({ y, width, height }) => [y, width, height])).toEqual(
    [all, across, across, across, across].map((width) => [0, width, 54]),
  );
  expect(line.children.map((tab) => tab.kind === "box" && tab.paint)).toEqual([
    block.rest,
    block.chosen,
    block.rest,
    block.rest,
    block.rest,
  ]);
});

it("gives a longer word the room it needs from its neighbours, all on one line", () => {
  const words = ["Prowess", "Luminary", "Havoc", "Insight"];
  const line = tabs({
    label: "Boards",
    face: "under",
    phone: true,
    chosen: "All",
    choose: () => {},
    choices: ["All", ...words].map((key) => ({ key, label: key, narrow: key === "All", iconUrl: "/i.png" })),
  });
  view.show(() => row([line], { width: 276 }));
  expect(words.map((word) => tabOf(word) !== undefined)).toEqual([true, true, true, true]);
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
});

it("gives every word of a phone's row of pictures the same room beside it, a short one as much as a long one", () => {
  const words = ["Prowess", "Luminary", "Havoc", "Insight"];
  const line = tabs({
    label: "Boards",
    face: "under",
    phone: true,
    chosen: "Havoc",
    choose: () => {},
    choices: ["All", ...words].map((key) => ({ key, label: key, narrow: key === "All", iconUrl: "/i.png" })),
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(row([line], { width: 296 }), 0, 0, 296, 54);
  const written = { ...APP_LOOK.type.labelStrong, size: 12, line: 15 };
  const beside = placed.children[0]!.children.slice(1).map(
    ({ width }, index) => (width - textWidth(words[index]!, written)) / 2,
  );
  expect(Math.max(...beside) - Math.min(...beside)).toBeLessThan(1);
});

it("names a tab drawn as its icon alone", () => {
  show({ choices: [{ key: "a", label: "Knights", iconUrl: "/knight.png", wordless: true }] });
  expect(tabOf("Knights").getAttribute("aria-label")).toBe("Knights");
});

it("shares the whole width among tabs that have no picture at all, on the plates of a button", () => {
  const line = tabs({
    label: "Shelves",
    face: "under",
    phone: true,
    chosen: "a",
    choose: () => {},
    choices: ["a", "b", "c"].map((key) => ({ key, label: "Radiance" })),
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(row([line], { width: 344 }), 0, 0, 344, 44);
  const across = (344 - 2 * 4) / 3;
  expect(placed.children[0]!.children.map(({ width, height }) => [width, height])).toEqual(
    [across, across, across].map((width) => [width, 44]),
  );
  const { secondary } = APP_LOOK.surface;
  expect(line.children.map((tab) => tab.kind === "box" && tab.paint)).toEqual([
    secondary.chosen,
    secondary.rest,
    secondary.rest,
  ]);
});

it.each([
  { count: 3, phone: true, size: 14 },
  { count: 4, phone: true, size: 12 },
  { count: 4, phone: false, size: 15 },
])("writes $count tabs of words alone at $size, phone: $phone", ({ count, phone, size }) => {
  const line = tabs({
    label: "Shelves",
    face: "under",
    phone,
    chosen: 0,
    choose: () => {},
    choices: Array.from({ length: count }, (_, key) => ({ key, label: "Radiance" })),
  });
  const sizes = line.children.map(
    (tab) => tab.kind === "box" && tab.children.flatMap((word) => (word.kind === "text" ? [word.style.size] : [])),
  );
  expect(sizes).toEqual(Array.from({ length: count }, () => [size]));
});

it("says a tab's count beside its word on a plate with no picture", () => {
  show({
    face: "under",
    phone: true,
    choices: [{ key: "a", label: "Friends", badge: { word: "3", label: "3 online" } }],
  });
  const named = [...surface.querySelectorAll('[role="tab"] [aria-label]')].map((part) =>
    part.getAttribute("aria-label"),
  );
  expect(named).toEqual(["3 online"]);
});
