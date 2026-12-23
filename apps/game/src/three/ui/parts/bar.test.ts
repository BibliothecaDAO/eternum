import { afterEach, beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import { column, type UiColor } from "../ui-node";
import { UiView } from "../ui-view";
import { barOf, type BarOptions } from "./bar";

const bar = barOf(APP_LOOK);
const WIDTH = 120;

let view: UiView;
let surface: HTMLElement;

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

const widthsDrawnIn = (options: BarOptions, color: UiColor): number[] => {
  view.show(() => column([bar({ width: WIDTH, ...options })], { align: "start" }));
  const widths: number[] = [];
  const ignore = () => {};
  view.draw({
    mist: () => {},
    plate: (_x, _y, width, _height, paint) => {
      if (String(paint.fill) === String(color)) widths.push(width);
    },
    moved: (_by, draw) => draw(),
    ring: ignore,
    line: ignore,
    image: ignore,
  });
  return widths;
};

it("fills as much of its width as there is, never past its end", () => {
  expect(widthsDrawnIn({ value: 30, max: 120 }, APP_LOOK.tone.good)).toEqual([30]);
  expect(widthsDrawnIn({ value: 500, max: 120 }, APP_LOOK.tone.good)).toEqual([WIDTH]);
  expect(widthsDrawnIn({ value: 0, max: 120 }, APP_LOOK.tone.good)).toEqual([]);
  expect(widthsDrawnIn({ value: 5, max: 0 }, APP_LOOK.tone.good)).toEqual([]);
});

it("tells its amount to a player who cannot see it, and only its bounds while it is not known", () => {
  view.show(() => column([bar({ label: "Stamina", value: 96, max: 120, segment: 30, width: WIDTH })]));
  const meter = () => surface.querySelector('[role="meter"]')!;
  expect(meter().getAttribute("aria-label")).toBe("Stamina");
  expect(meter().getAttribute("aria-valuenow")).toBe("96");
  expect(meter().getAttribute("aria-valuemax")).toBe("120");
  view.show(() => column([bar({ label: "Stamina", value: null, max: 120, width: WIDTH })]));
  expect(meter().getAttribute("aria-valuenow")).toBeNull();
});

it("says nothing when it only repeats the words beside it", () => {
  view.show(() => column([bar({ value: 96, max: 120, width: WIDTH })]));
  expect(surface.querySelector('[role="meter"]')).toBeNull();
});

it("adds what is gained in gold, up to the bar's end", () => {
  expect(widthsDrawnIn({ value: 30, max: 120, gain: 60 }, APP_LOOK.bar.fill.gold![0])).toEqual([60]);
  expect(widthsDrawnIn({ value: 90, max: 120, gain: 60 }, APP_LOOK.bar.fill.gold![0])).toEqual([30]);
});
