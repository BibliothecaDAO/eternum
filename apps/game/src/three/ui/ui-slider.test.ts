import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { VIEW_STYLE } from "./ui-kit";
import { APP_LOOK } from "./ui-look";
import { column, row, slider } from "./ui-node";
import { UiView } from "./ui-view";

const { tone, bar, disc } = APP_LOOK;
const WIDTH = 218;

let view: UiView;
let surface: HTMLElement;
let value: number;

const show = (options: { disabled?: boolean; step?: number } = {}) =>
  view.show(() =>
    row(
      [
        column(
          [
            slider({
              value,
              min: 0,
              max: 100,
              step: 1,
              disabled: false,
              thumb: 18,
              fill: tone.gold,
              rest: bar.track,
              thumbFace: disc.add.rest,
              width: WIDTH,
              element: { tag: "input", label: "Troops" },
              onSlide: (next) => ((value = next), show(options)),
              ...options,
            }),
            column([], { height: 3000 }),
          ],
          { key: "page", width: 400, height: 300, scroll: {} },
        ),
      ],
      { align: "start" },
    ),
  );
const range = () => surface.querySelector<HTMLInputElement>('input[type="range"]')!;
const point = (type: string, clientX: number, clientY = 9, pointerType = "mouse") =>
  range().dispatchEvent(
    Object.assign(new MouseEvent(type, { clientX, clientY, bubbles: true }), { pointerId: 1, pointerType }),
  );
const scrolledTo = () => {
  view.advance(10);
  return surface.querySelector<HTMLElement>("[style*='translateY']")!.style.transform;
};

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  value = 20;
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});

afterEach(() => {
  view.dispose();
  surface.remove();
  vi.restoreAllMocks();
});

it("follows the mouse from the press to its release", () => {
  show();
  point("pointerdown", 109);
  expect(value).toBe(50);
  point("pointermove", 159);
  expect(value).toBe(75);
  point("pointerup", 159);
  point("pointermove", 20);
  expect(value).toBe(75);
});

it("goes by its steps, and no further than the last whole one", () => {
  show({ step: 30 });
  point("pointerdown", 103);
  expect(value).toBe(60);
  point("pointermove", 209);
  expect(value).toBe(90);
  expect(range().value).toBe("90");
});

it("lets a finger that goes down the page scroll it, and one that goes across slide", () => {
  show();
  point("pointerdown", 109, 100, "touch");
  point("pointermove", 110, 85, "touch");
  point("pointermove", 110, 60, "touch");
  point("pointercancel", 110, 60, "touch");
  expect(value).toBe(20);
  expect(scrolledTo()).toBe("translateY(-25px)");
  point("pointerdown", 49, 9, "touch");
  point("pointermove", 59, 10, "touch");
  expect(value).toBe(25);
  point("pointerup", 59, 10, "touch");
});

it("takes a finger's tap, and the arrow keys the browser gives a range", () => {
  show();
  point("pointerdown", 189, 9, "touch");
  point("pointerup", 189, 9, "touch");
  expect(value).toBe(90);
  range().value = "91";
  range().dispatchEvent(new Event("input", { bubbles: true }));
  expect(value).toBe(91);
});

it("keeps the thumb on its track when the amount is more than it can show", () => {
  value = 900;
  show();
  const right: number[] = [];
  const ignore = () => {};
  view.draw({
    plate: (x, _y, width) => void right.push(x + width),
    mist: () => {},
    moved: (_by, draw) => draw(),
    ring: ignore,
    line: ignore,
    image: ignore,
  });
  const pageScrollbar = 398;
  expect(right.toSorted((one, other) => other - one).slice(0, 2)).toEqual([pageScrollbar, WIDTH]);
});

it("reads the mouse on a surface drawn at another scale", () => {
  show();
  const { innerWidth: width, innerHeight: height } = window;
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 0, width / 2, height / 2));
  point("pointerdown", 10 + 159 / 2);
  expect(value).toBe(75);
});

it("stays still while it is out of reach", () => {
  show({ disabled: true });
  point("pointerdown", 109);
  expect([value, range().disabled]).toEqual([20, true]);
});
