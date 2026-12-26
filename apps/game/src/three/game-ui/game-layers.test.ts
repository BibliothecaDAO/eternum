import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { sheetsSteppedBack } from "@/testing/sheet-history";
import { column, stack, type UiPaint } from "@/three/ui/ui-node";
import type { UiPainter } from "@/three/ui/ui-view";

import { gameLayers, openGameView, openGameWindow } from "./game-layers";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";

const VIEW_STYLE = kitOf(hudLook("frontier", false)).viewStyle;

const plates: number[][] = [];
const painter: UiPainter = {
  holds: () => true,
  plate: (x, y, width, height) => void plates.push([x, y, width, height]),
  mist: (x, y, width, height) => void plates.push([x, y, width, height]),
  moved: (_by, draw) => draw(),
  ring: () => {},
  line: () => {},
  image: () => {},
};

const atDesktop = (desktop: boolean) =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: desktop })),
  );

const openPanelOf = (name: Parameters<typeof openGameView>[0], width: number) => {
  const opened = openGameView(name, VIEW_STYLE);
  opened.view.show(() =>
    column([column([], { width, height: 10, paint: { fill: [1, 1, 1, 1] } })], { align: "start" }),
  );
  return opened;
};

const drawn = () => {
  plates.length = 0;
  for (const layer of gameLayers.shown) layer.draw(painter);
  return plates.map(([, , width]) => width);
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return parseFloat(this.style.width);
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return parseFloat(this.style.height);
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await sheetsSteppedBack();
});

it("draws a popup over a panel and the panel over the frame, whichever opened first", () => {
  atDesktop(false);
  gameLayers.resize({ width: 390, height: 844 });
  const opened = [openPanelOf("popup", 30), openPanelOf("frame", 10), openPanelOf("panel", 20)];
  expect(drawn()).toEqual([10, 20, 30]);
  opened[0]!.close();
  expect(drawn()).toEqual([10, 20]);
  for (const view of opened.slice(1)) view.close();
  expect(drawn()).toEqual([]);
});

it("keeps the interface on the page when the stage it replaced closes late", () => {
  const leaveFirst = gameLayers.standIn(document.body);
  const leaveSecond = gameLayers.standIn(document.body);
  leaveFirst();
  expect(document.querySelectorAll("[data-game-interface]")).toHaveLength(1);
  leaveSecond();
  expect(document.querySelectorAll("[data-game-interface]")).toHaveLength(0);
});

const openWindowOf = (width: number, light?: UiPaint["mist"]) => {
  const opened = openGameWindow(VIEW_STYLE, gameLayers);
  opened.view.show(() =>
    stack([column([], { width, height: 10, paint: { fill: [1, 1, 1, 1], mist: light } })], {
      key: "over",
      width: 390,
      height: 844,
      paint: { fill: [0, 0, 0, 1] },
      element: { tag: "div", layer: { modal: true } },
    }),
  );
  return opened;
};

it("keeps a closed window drawn while it leaves, and lets go of the page at once", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  gameLayers.standIn(document.body);
  const opened = openWindowOf(200);
  gameLayers.advance(0.05);
  opened.close();
  expect(opened.surface.isConnected).toBe(false);
  expect(drawn()).toContain(200);
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
  expect(drawn()).toEqual([]);
});

it("leaves nothing where a window with its own light stood, once it is closed", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  gameLayers.standIn(document.body);
  const opened = openWindowOf(200, { tint: "surface", on: "panel" });
  gameLayers.advance(1);
  expect(drawn()).toContain(200);
  opened.close();
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
  expect(drawn()).toEqual([]);
});

it("gives a window's place to the one that replaces it, with no second ground behind", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  gameLayers.standIn(document.body);
  openWindowOf(200).close();
  const next = openWindowOf(300);
  expect(drawn()).toEqual([390, 300]);
  next.close();
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
});
