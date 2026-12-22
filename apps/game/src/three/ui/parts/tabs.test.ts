import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { kitOf, VIEW_STYLE } from "../ui-kit";
import { UiLayout } from "../ui-layout";
import { APP_LOOK } from "../ui-look";
import { column, row } from "../ui-node";
import { UiView } from "../ui-view";
import type { TabsOptions } from "./tabs";

const { tabs } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: Partial<TabsOptions<string>>) =>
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

it.each(["plain", "boxed", "underlined", "column"] as const)(
  "chooses the tab pressed, and says which one stands: %s",
  (face) => {
    const choose = vi.fn();
    show({ choose, face });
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
  { word: "A longer word", widths: [94, 136, 94] },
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

it("names a tab drawn as its icon alone", () => {
  show({ choices: [{ key: "a", label: "Knights", iconUrl: "/knight.png", wordless: true }] });
  expect(tabOf("Knights").getAttribute("aria-label")).toBe("Knights");
});
