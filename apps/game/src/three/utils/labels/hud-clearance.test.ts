// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import {
  centreBesideHud,
  HUD_COLUMN_MARK,
  HUD_FOOT_MARK,
  HUD_HUNG_MARK,
  HUD_TOP_MARK,
  heightClearOfTop,
  openMapArea,
} from "./hud-clearance";

/** A HUD column at these screen bounds, as the HUD marks it. */
const column = (left: number, right: number) => {
  const element = document.createElement("aside");
  Object.entries(HUD_COLUMN_MARK).forEach(([name, value]) => element.setAttribute(name, value));
  element.getBoundingClientRect = () => ({ left, right, top: 60, bottom: 1060 }) as DOMRect;
  document.body.append(element);
};

afterEach(() => document.body.replaceChildren());

const COLUMNS = [
  { left: 12, right: 332, top: 60, bottom: 1060 },
  { left: 1588, right: 1908, top: 60, bottom: 1060 },
];
const centreOf = (x: number, y: number, width: number, pageWidth = 1920) =>
  centreBesideHud({ x, y }, width, pageWidth, pageWidth === 1920 ? COLUMNS : []);

it("stands words said over the open map beside the column they would reach under", () => {
  expect(centreOf(425, 200, 300)).toBe(482);
  expect(centreOf(1500, 400, 300)).toBe(1438);
});

it("leaves words over their place clear of the columns, under one, or above it", () => {
  expect([centreOf(900, 200, 300), centreOf(200, 200, 300), centreOf(425, 20, 300)]).toEqual([900, 200, 425]);
});

it("holds words whole on a narrow phone, and leaves alone those that are off it", () => {
  const phone = (x: number, width: number) => centreOf(x, 420, width, 390);
  expect([phone(310, 200), phone(410, 232), phone(40, 200), phone(195, 200), phone(600, 200)]).toEqual([
    282, 266, 108, 195, 600,
  ]);
});

it("finds the map's open area between the columns, below their tops and above the order bubbles", () => {
  column(12, 332);
  column(1588, 1908);
  const foot = document.createElement("div");
  Object.entries(HUD_FOOT_MARK).forEach(([name, value]) => foot.setAttribute(name, value));
  foot.getBoundingClientRect = () => ({ left: 344, right: 1576, top: 960, bottom: 1060 }) as DOMRect;
  document.body.append(foot);
  expect(openMapArea({ width: 1920, height: 1080 })).toEqual({ left: 332, right: 1588, top: 60, bottom: 960 });
});

it("is the whole viewport where the HUD marks nothing", () => {
  expect(openMapArea({ width: 1920, height: 1080 })).toEqual({ left: 0, right: 1920, top: 0, bottom: 1080 });
});

it("starts a phone's open area under its top band and ends it on its foot", () => {
  const mark = (marks: Record<string, string>, rect: Partial<DOMRect>) => {
    const element = document.createElement("div");
    Object.entries(marks).forEach(([name, value]) => element.setAttribute(name, value));
    element.getBoundingClientRect = () => rect as DOMRect;
    document.body.append(element);
  };
  mark(HUD_TOP_MARK, { left: 8, right: 382, top: 8, bottom: 150 });
  mark(HUD_FOOT_MARK, { left: 8, right: 382, top: 700, bottom: 836 });
  const phone = { width: 390, height: 844 };
  expect(openMapArea(phone)).toEqual({ left: 0, right: 390, top: 150, bottom: 700 });
});

it("ends a phone's open area on a sheet standing across its middle, and leaves a desktop's docked sheet beside it", () => {
  const mark = (attributes: Record<string, string>, rect: Partial<DOMRect>) => {
    const element = document.createElement("div");
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    element.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, height: 0, ...rect }) as DOMRect;
    document.body.append(element);
    return element;
  };
  mark(HUD_TOP_MARK, { left: 8, right: 382, top: 8, bottom: 76, height: 68 });
  mark(HUD_FOOT_MARK, { left: 8, right: 382, top: 770, bottom: 836, height: 66 });
  const sheet = mark({ "data-kit-sheet": "" }, { left: 8, right: 382, top: 384, bottom: 764, height: 380 });
  expect(openMapArea({ width: 390, height: 844 })).toEqual({ left: 0, right: 390, top: 76, bottom: 384 });
  // A desktop's sheet stands in the right rail, beside the map: the foot stays where it was.
  sheet.getBoundingClientRect = () => ({ left: 1500, right: 1900, top: 76, bottom: 900, height: 824 }) as DOMRect;
  expect(openMapArea({ width: 1920, height: 1080 })).toEqual({ left: 0, right: 1920, top: 76, bottom: 770 });
});

it("leaves a card hung from the HUD's top to the band it hangs in, and never turns the open area inside out", () => {
  const mark = (attributes: Record<string, string>, rect: Partial<DOMRect>, parent: HTMLElement = document.body) => {
    const element = document.createElement("div");
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    element.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0, height: 0, ...rect }) as DOMRect;
    parent.append(element);
    return element;
  };
  const phone = { width: 390, height: 844 };
  const band = mark(HUD_TOP_MARK, { left: 8, right: 382, top: 8, bottom: 400, height: 392 });
  mark(HUD_FOOT_MARK, { left: 8, right: 382, top: 700, bottom: 836, height: 136 });
  mark({ "data-kit-sheet": "" }, { left: 8, right: 382, top: 64, bottom: 400, height: 336 }, band);
  expect(openMapArea(phone)).toEqual({ left: 0, right: 390, top: 400, bottom: 700 });
  mark({ "data-kit-sheet": "" }, { left: 8, right: 382, top: 300, bottom: 502, height: 202 });
  expect(openMapArea(phone)).toMatchObject({ top: 400, bottom: 400 });
  band.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, bottom: 0 }) as DOMRect;
  expect(openMapArea(phone)).toMatchObject({ top: 0, bottom: 300 });
});

it("keeps a desktop's open area where it was while a card hangs under its top bar", () => {
  column(12, 332);
  column(1588, 1908);
  const hung = document.createElement("div");
  Object.entries(HUD_HUNG_MARK).forEach(([name, value]) => hung.setAttribute(name, value));
  const card = document.createElement("div");
  card.setAttribute("data-kit-sheet", "");
  card.getBoundingClientRect = () => ({ left: 700, right: 1100, top: 60, bottom: 360, height: 300 }) as DOMRect;
  hung.append(card);
  document.body.append(hung);
  expect(openMapArea({ width: 1920, height: 1080 })).toEqual({ left: 332, right: 1588, top: 60, bottom: 1080 });
});

it.each([
  ["short, with a label too tall for its half", { top: 160, bottom: 340 }, 95, 263],
  ["short, with a label that fits", { top: 160, bottom: 340 }, 80, 250],
  ["tall", { top: 160, bottom: 700 }, 95, 430],
  ["shorter than the label", { top: 160, bottom: 240 }, 95, 240],
])("aims at the middle of the open map, or lower to keep a label under the top band: %s", (_, edges, reach, height) => {
  expect(heightClearOfTop({ left: 0, right: 360, ...edges }, reach)).toBe(height);
});
