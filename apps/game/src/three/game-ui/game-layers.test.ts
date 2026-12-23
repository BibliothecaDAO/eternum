import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { column } from "@/three/ui/ui-node";
import type { UiPainter } from "@/three/ui/ui-view";

import { gameLayers, openGameView } from "./game-layers";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";

const VIEW_STYLE = kitOf(hudLook("frontier", false)).viewStyle;

const plates: number[][] = [];
const painter: UiPainter = {
  holds: () => true,
  plate: (x, y, width, height) => void plates.push([x, y, width, height]),
  mist: () => {},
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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

it("lays a desktop screen out in the design's pixels and draws it at the screen's scale", () => {
  atDesktop(true);
  gameLayers.resize({ width: 2880, height: 2100 });
  const opened = openPanelOf("panel", 100);
  expect([opened.surface.style.width, opened.surface.style.transform]).toEqual(["1440px", "scale(2)"]);
  expect(drawn()).toEqual([200]);
  opened.close();
});

it("keeps the interface on the page when the stage it replaced closes late", () => {
  const leaveFirst = gameLayers.standIn(document.body);
  const leaveSecond = gameLayers.standIn(document.body);
  leaveFirst();
  expect(document.querySelectorAll("[data-game-interface]")).toHaveLength(1);
  leaveSecond();
  expect(document.querySelectorAll("[data-game-interface]")).toHaveLength(0);
});
