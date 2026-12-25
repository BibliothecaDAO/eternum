import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { FigureRoll } from "../figure-roll";
import { kitOf, appViewStyle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { sizeWithin } from "../ui-layout";
import type { UiBox, UiNode } from "../ui-node";
import { UiView } from "../ui-view";
import type { FigureOptions } from "./figure";

const { figure } = kitOf(APP_LOOK);

let view: UiView;
let surface: HTMLElement;

const show = (options: FigureOptions) => view.show(() => figure(options));

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, appViewStyle());
});

afterEach(() => {
  view.dispose();
  surface.remove();
  vi.useRealTimers();
});

it("reads its value, then what it counts", () => {
  show({ value: "3/7", caption: "Stage 3 of 7" });
  expect(surface.textContent).toBe("3/7Stage 3 of 7");
});

it("is one picture with its own words where it has a label", () => {
  show({ value: "120", caption: "+6/min", label: "Wheat, 120, 6 more each minute" });
  expect(surface.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe("Wheat, 120, 6 more each minute");
});

it("answers a press and tells whether what it opens is open", () => {
  const press = vi.fn();
  show({ value: "120", label: "Wheat", press, expanded: false });
  const cell = surface.querySelector("button")!;
  expect(cell.getAttribute("aria-expanded")).toBe("false");
  cell.click();
  expect(press).toHaveBeenCalledTimes(1);
  show({ value: "120", label: "Wheat", press, expanded: true });
  expect(surface.querySelector("button")!.getAttribute("aria-expanded")).toBe("true");
});

it("stands without a box until it is pointed at or opened", () => {
  const still = figure({ value: "120", press: () => {} });
  expect([still.paint!.rendered, still.paint!.fill, still.hover!.fill]).toEqual([undefined, undefined, APP_LOOK.hover]);
  const { fill, border } = figure({ value: "120", press: () => {}, expanded: true }).paint!;
  const { chosen } = APP_LOOK.surface.quiet;
  expect([fill, border]).toEqual([chosen.fill, chosen.border]);
});

it("runs to its new value from the one it showed", () => {
  vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  const roll = new FigureRoll(() => false);
  const holds = (amount: number) =>
    show({ roll: { by: roll, key: "wheat", amount, write: (shown) => String(Math.round(shown)) } });
  holds(100);
  expect(surface.textContent).toBe("100");
  holds(200);
  expect(surface.textContent).toBe("100");
  vi.advanceTimersByTime(1_500);
  holds(200);
  expect(surface.textContent).toBe("200");
});

it("stands as tall still as when it can be pressed, so a row that mixes both is even", () => {
  const heightOf = (options: FigureOptions) => {
    show({ size: "small", iconUrl: "/wheat.png", value: "120", caption: "+6/min", label: "Wheat", ...options });
    return surface.querySelector<HTMLElement>('[aria-label="Wheat"]')!.style.height;
  };
  const still = heightOf({});
  expect(parseFloat(still)).toBeGreaterThan(0);
  expect(heightOf({ press: () => {} })).toBe(still);
});

it("burns behind its picture alone, and only when asked", () => {
  const burning = (options: FigureOptions): UiBox[] => {
    const every = (node: UiNode | false | null | undefined): UiBox[] =>
      node && node.kind === "box" ? [node, ...node.children.flatMap(every)] : [];
    return every(figure(options)).filter(({ paint }) => paint?.mist?.on === "burst");
  };
  expect(burning({ value: "5", iconUrl: "/i.webp" })).toEqual([]);
  const [flames, ...others] = burning({ value: "5", caption: "Paid", iconUrl: "/i.webp", burning: true });
  expect(others).toEqual([]);
  expect(flames!.children).toMatchObject([{ kind: "image", url: "/i.webp" }]);
});

it("keeps a long value on one line in a narrow place", () => {
  const long = figure({ value: "250,000 wheat to share", size: "huge" });
  expect(sizeWithin(long, 160).height).toBeLessThanOrEqual(sizeWithin(long, 1_000).height);
});
