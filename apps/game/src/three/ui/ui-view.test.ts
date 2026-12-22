import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { list, panel, TYPE, VIEW_STYLE } from "./ui-kit";
import { column, text } from "./ui-node";
import { UiView } from "./ui-view";

const INK = [1, 1, 1, 1] as const;
const VISIBLE_ROWS = 10;

let view: UiView;
let surface: HTMLElement;

const twins = () => [...surface.querySelectorAll<HTMLElement>("ol > li")];
const places = () => twins().map((twin) => Number(twin.getAttribute("aria-posinset")));
const wheel = (deltaY: number) => {
  surface.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: 20, clientY: 20, cancelable: true }));
  view.advance(10);
};
const rowHeight = () => parseFloat(twins()[0]!.style.height);
const pinnedBy = () => surface.querySelector<HTMLElement>("[data-own]")!.style.transform;
const showPlayers = (count: number, own: number | null) =>
  view.show(() =>
    column([
      list({
        key: "players",
        entries: Array.from({ length: count }, (_, index) => ({ index, own: index === own })),
        valueOf: ({ index }) => String(index),
        rowOf: ({ index, own: mine }) => ({
          key: `player-${index}`,
          own: mine,
          lead: [],
          name: text(`Player ${index}`, TYPE.label, INK),
          figure: { iconUrl: "/glory.png", value: String(index), label: "" },
          press: () => {},
        }),
        visibleRows: VISIBLE_ROWS,
        boxed: false,
      }),
    ]),
  );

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

it("stands a part for each panel, named by its title, where presses, the camera and the playtests find it", () => {
  view.show(() => column([panel({ title: "Stores", body: [text("Wheat", TYPE.label, INK)] })]));
  const part = surface.querySelector<HTMLElement>("[data-hud-part]")!;
  expect(part.getAttribute("aria-label")).toBe("Stores");
  expect(part.style.pointerEvents).toBe("auto");
});

it("builds only the rows of a long list near the view, and says how many there are", () => {
  showPlayers(1_000, null);
  expect(places()).toEqual(Array.from({ length: 19 }, (_, index) => index + 1));
  expect(twins()[0]!.getAttribute("aria-setsize")).toBe("1000");
});

it("brings the last row into place when the list is scrolled to its end, and the first back at its top", () => {
  showPlayers(1_000, null);
  wheel(1_000_000);
  expect(twins().at(-1)!.textContent).toContain("Player 999");
  expect(places()).not.toContain(1);
  wheel(-1_000_000);
  expect(twins()[0]!.textContent).toContain("Player 0");
  expect(places()).not.toContain(1_000);
});

it("holds the player's own row at the list's edge until its place is in view", () => {
  showPlayers(100, 50);
  expect(pinnedBy()).toBe(`translateY(${-(51 - VISIBLE_ROWS) * rowHeight()}px)`);
  wheel(46 * rowHeight());
  expect(pinnedBy()).toBe("translateY(0px)");
  wheel(1_000_000);
  expect(pinnedBy()).toBe(`translateY(${(100 - VISIBLE_ROWS - 50) * rowHeight()}px)`);
  const onTop = twins().filter((twin) => twin.style.zIndex !== "");
  expect(onTop.map((twin) => twin.textContent)).toEqual([expect.stringContaining("Player 50")]);
});

it("keeps the player's own row and the focused row wherever the list stands", () => {
  showPlayers(1_000, 500);
  const focused = twins()[2]!.querySelector("button")!;
  focused.focus();
  wheel(400);
  wheel(1_000_000);
  expect(places()).toContain(501);
  expect(surface.querySelector("[data-own]")!.textContent).toContain("Player 500");
  expect(document.activeElement).toBe(focused);
  expect(focused.closest("li")!.getAttribute("aria-posinset")).toBe("3");
});
