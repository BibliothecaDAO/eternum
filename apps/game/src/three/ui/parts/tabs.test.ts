import { aspects } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";

import { kitOf, appViewStyle } from "../ui-kit";
import { UiLayout } from "../ui-layout";
import { APP_LOOK, FINGER_PRESS } from "../ui-look";
import { column, row, type UiNode } from "../ui-node";
import { textWidth } from "../ui-type";
import { UiView } from "../ui-view";
import type { TabsOptions } from "./tabs";

const { tabs } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: Partial<Pick<TabsOptions<string>, "choices" | "chosen" | "choose">>) =>
  view.show(() =>
    tabs({
      phone: true,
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
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
});

it("chooses the tab pressed, and says which one stands", () => {
  const choose = vi.fn();
  show({ choose });
  expect(tabOf("Surface").getAttribute("aria-selected")).toBe("true");
  expect(tabOf("Deep").getAttribute("aria-selected")).toBe("false");
  tabOf("Deep").click();
  expect(choose.mock.calls).toEqual([["c"]]);
});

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

it("gives a longer word the room it needs from its neighbours, all on one line", () => {
  const words = aspects.map(({ name }) => name);
  const line = tabs({
    label: "Boards",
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
  const words = aspects.map(({ name }) => name);
  const line = tabs({
    label: "Boards",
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

it("shares the whole width among tabs that have no picture, each within a finger's reach, the chosen one apart", () => {
  const line = tabs({
    label: "Shelves",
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
  expect(placed.children[0]!.children.map(({ width }) => width)).toEqual([across, across, across]);
  const [chosen, ...rest] = nonEmpty(line.children).map((tab) => (tab.kind === "box" ? tab : column([])));
  expect(Math.max(chosen!.height ?? 0, chosen!.leastPress ?? 0)).toBeGreaterThanOrEqual(FINGER_PRESS);
  for (const tab of nonEmpty(rest)) expect(tab.paint).not.toEqual(chosen!.paint);
});

it("keeps a row of words even while they fit, and gives a longer word the room it needs", () => {
  const widths = (words: string[]) => {
    const line = tabs({
      label: "Skins",
      phone: true,
      chosen: words[0]!,
      choose: () => {},
      choices: words.map((key) => ({ key, label: key })),
    });
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    ).place(row([line], { width: 344 }), 0, 0, 344, 44);
    return placed.children[0]!.children.map(({ width }) => width);
  };
  expect(new Set(widths(["One", "Four", "Longer", "Letters"])).size).toBe(1);
  const [longest, ...others] = widths(["TwelveLetter", "Four", "Letters", "Longer"]);
  expect(longest).toBeGreaterThan(textWidth("TwelveLetter", { ...APP_LOOK.type.labelStrong, size: 12 }));
  expect(new Set(others).size).toBe(1);
  expect(longest).toBeGreaterThan(others[0]!);
});

it("keeps a row of words with their counts inside its room, the margins giving way before the words", () => {
  const words = ["EightLet", "SixLet", "LettersX"];
  const line = tabs({
    label: "Rooms",
    phone: true,
    chosen: "SixLet",
    choose: () => {},
    choices: words.map((key) => ({ key, label: key, badge: { word: "12", label: "12 unread" } })),
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  ).place(row([line], { width: 296 }), 0, 0, 296, 44);
  const drawn = placed.children[0]!.children;
  const last = drawn.at(-1)!;
  expect(last.x + last.width).toBeLessThanOrEqual(296);
  nonEmpty(drawn).forEach(({ children: [face], x, width }) => {
    const [inside] = face!.children;
    expect(inside!.x).toBeGreaterThanOrEqual(x + 4);
    expect(inside!.x + inside!.width).toBeLessThanOrEqual(x + width - 4);
  });
});

it("stands a tab's count at its word, however wide the tab", () => {
  for (const width of [120, 460]) {
    const line = tabs({
      label: "Rooms",
      phone: false,
      chosen: null,
      choose: () => {},
      choices: [{ key: "a", label: "Messages", badge: { word: "1", label: "1 unread" } }],
    });
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    ).place(row([line], { width }), 0, 0, width, 44);
    const [face, badge] = placed.children[0]!.children[0]!.children;
    const [word] = face!.children;
    expect(Math.abs(badge!.x - (word!.x + word!.width))).toBeLessThanOrEqual(3);
  }
});

it.each([
  { count: 3, phone: true, size: 14 },
  { count: 4, phone: true, size: 12 },
  { count: 4, phone: false, size: 15 },
])("writes $count tabs of words alone at $size, phone: $phone", ({ count, phone, size }) => {
  const line = tabs({
    label: "Shelves",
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
    choices: [{ key: "a", label: "Friends", badge: { word: "3", label: "3 online" } }],
  });
  const named = [...surface.querySelectorAll('[role="tab"] [aria-label]')].map((part) =>
    part.getAttribute("aria-label"),
  );
  expect(named).toEqual(["3 online"]);
});

it("lights the chosen tab alone, and draws no frame round any, with pictures or without", () => {
  const rimmed = (node: UiNode): string[] =>
    node.kind === "box"
      ? [node.paint?.rendered?.tile.face ?? "bare", ...node.children.flatMap(rimmed)].filter((face) => face !== "bare")
      : [];
  for (const iconUrl of [undefined, "/i.png"]) {
    const line = tabs({
      label: "Shelves",
      phone: false,
      chosen: "b",
      choose: () => {},
      choices: ["a", "b", "c"].map((key) => ({ key, label: key, iconUrl })),
    });
    expect(nonEmpty(line.children).map(rimmed)).toEqual([[], ["lit"], []]);
  }
});
