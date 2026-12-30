import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as soundCues from "@/audio/sound-cues";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { sheetsSteppedBack } from "@/testing/sheet-history";
import { column, row, stack } from "@/three/ui/ui-node";
import type { UiPainter } from "@/three/ui/ui-view";

import { gameLayers, launcherLayers, openGameView, openGameWindow } from "./game-layers";
import { hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";

const VIEW_STYLE = kitOf(hudLook("frontier", false)).viewStyle;

const plates: number[][] = [];
let isPictureComing = false;
const painter: UiPainter = {
  hasAllOf: (draw) => {
    const before = plates.length;
    draw();
    plates.length = before;
    return !isPictureComing;
  },
  plate: (x, y, width, height) => void plates.push([x, y, width, height]),
  burst: (x, y, width, height) => void plates.push([x, y, width, height]),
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
  giveTestPageAnInterfaceSurface();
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

const openWindowOf = (width: number, burning = false, isStill = false) => {
  const opened = openGameWindow({ ...VIEW_STYLE, isStill: () => isStill }, gameLayers);
  opened.view.show(() =>
    stack([column([], { width, height: 10, burning, paint: burning ? undefined : { fill: [1, 1, 1, 1] } })], {
      key: "over",
      width: 390,
      height: 844,
      paint: { fill: [0, 0, 0, 1] },
      element: { tag: "div", layer: { modal: true } },
    }),
  );
  return opened;
};

it("opens a window once every picture it shows is there, whole on its first frame", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  isPictureComing = true;
  const opened = openWindowOf(200);
  gameLayers.advance(0.2);
  expect(drawn()).toEqual([]);
  isPictureComing = false;
  expect(drawn()).toEqual([390, 200]);
  opened.close();
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
});

it("opens a window without a picture that never comes, after a second", () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  isPictureComing = true;
  const opened = openWindowOf(200);
  vi.advanceTimersByTime(990);
  expect(drawn()).toEqual([]);
  vi.advanceTimersByTime(10);
  expect(drawn()).toEqual([390, 200]);
  isPictureComing = false;
  opened.close();
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
  vi.useRealTimers();
});

it("opens a page inside the game's frame whole too, and draws the frame around it meanwhile", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  isPictureComing = true;
  const opened = openGameView("frame", VIEW_STYLE);
  const box = (width: number, page: boolean) =>
    column([], {
      width,
      height: 10,
      paint: { fill: [1, 1, 1, 1] },
      element: page ? { tag: "div", layer: { modal: false } } : undefined,
    });
  opened.view.show(() => column([box(20, false), box(30, true)], { align: "start" }));
  expect(drawn()).toEqual([20]);
  isPictureComing = false;
  expect(drawn()).toEqual([20, 30]);
  opened.close();
});

it("leaves a match page standing until the page that takes its place is whole", async () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  const opened = openGameView("frame", VIEW_STYLE);
  const pageOf = (title: string, width: number) =>
    kitOf(hudLook("frontier", false)).frame({
      banner: { eyebrow: "Realm", artUrl: "/mark.webp" },
      title,
      width: 300,
      maxHeight: 400,
      body: [row([column([], { width, height: 10, paint: { fill: [1, 1, 1, 1] } })])],
    });
  opened.view.show(() => pageOf("one", 21));
  await vi.waitFor(() => expect(drawn()).toContain(21));
  isPictureComing = true;
  opened.view.show(() => column([]));
  opened.view.show(() => pageOf("other", 31));
  const waiting = drawn();
  expect([waiting.includes(21), waiting.includes(31)]).toEqual([true, false]);
  isPictureComing = false;
  const come = drawn();
  expect([come.includes(21), come.includes(31)]).toEqual([false, true]);
  opened.close();
});

it("leaves a list where the player scrolled it until the page that takes its place is whole", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  const opened = openGameView("frame", VIEW_STYLE);
  const box = (height: number, page = false) =>
    column([], {
      width: 20,
      height,
      paint: { fill: [1, 1, 1, 1] },
      element: page ? { tag: "div", layer: { modal: false } } : undefined,
    });
  const topOfTheList = () => {
    drawn();
    return plates.find(([, , , height]) => height === 1_500)?.[1];
  };
  opened.view.show(() => column([box(1_500)], { scroll: {} }));
  const wheel = () =>
    opened.surface.dispatchEvent(new WheelEvent("wheel", { deltaY: 50, clientX: 5, clientY: 5, cancelable: true }));
  wheel();
  opened.view.advance(5);
  const scrolled = topOfTheList();
  expect(scrolled).toBeLessThan(0);
  isPictureComing = true;
  opened.view.show(() => box(30, true));
  wheel();
  expect(topOfTheList()).toBe(scrolled);
  isPictureComing = false;
  expect(topOfTheList()).toBeUndefined();
  opened.close();
});

it("answers at once under a page out of the player's sight whose pictures never come", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  isPictureComing = true;
  const opened = openGameView("frame", VIEW_STYLE);
  const box = (width: number, height: number, comesWhole?: string) =>
    column([], { width, height, comesWhole, paint: { fill: [1, 1, 1, 1] } });
  const list = (width: number) => column([box(width, 10), box(1, 1_500), box(40, 10, "below")], { scroll: {} });
  opened.view.show(() => list(20));
  expect(drawn()[0]).toBe(20);
  opened.view.show(() => list(30));
  expect(drawn()[0]).toBe(30);
  opened.close();
  isPictureComing = false;
});

it("leaves nothing of a window closed before it was whole", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  isPictureComing = true;
  openWindowOf(200).close();
  isPictureComing = false;
  expect(drawn()).toEqual([]);
});

it.each([false, true])(
  "keeps the window a player leaves on the page until the next one is whole, with less motion %s",
  (isStill) => {
    gameLayers.resize({ width: 390, height: 844 });
    atDesktop(false);
    const first = openWindowOf(200, undefined, isStill);
    expect(drawn()).toEqual([390, 200]);
    gameLayers.advance(1);
    isPictureComing = true;
    first.close();
    const next = openWindowOf(300, undefined, isStill);
    gameLayers.advance(0.2);
    gameLayers.takeChanged();
    expect(drawn()).toEqual([390, 200]);
    isPictureComing = false;
    expect(gameLayers.takeChanged()).toBe(true);
    expect(drawn()).toEqual([390, 300]);
    gameLayers.advance(0.2);
    gameLayers.takeChanged();
    expect(gameLayers.takeChanged()).toBe(false);
    next.close();
    for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
  },
);

it("keeps a closed window drawn while it leaves, and lets go of the page at once", () => {
  gameLayers.resize({ width: 390, height: 844 });
  atDesktop(false);
  gameLayers.standIn(document.body);
  const opened = openWindowOf(200);
  expect(drawn()).toEqual([390, 200]);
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
  const opened = openWindowOf(200, true);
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
  const first = openWindowOf(200);
  expect(drawn()).toEqual([390, 200]);
  first.close();
  const next = openWindowOf(300);
  expect(drawn()).toEqual([390, 300]);
  next.close();
  for (let frame = 0; frame < 8; frame += 1) gameLayers.advance(1 / 60);
});

it("sounds a press once when it opens or closes a launcher window, and a window closed by a key once too", () => {
  const heard = vi.spyOn(soundCues, "playSound").mockImplementation(() => {});
  const clock = vi.spyOn(performance, "now");
  const soundsOf = (at: number, act: () => void) => {
    heard.mockClear();
    clock.mockReturnValue(at);
    act();
    return heard.mock.calls.length;
  };
  let opened: ReturnType<typeof openGameWindow> | null = null;
  const page = openGameView("panel", VIEW_STYLE, launcherLayers);
  const pressed = (act: () => void) => () => {
    page.view.show(() => column([], { width: 40, height: 40, element: { tag: "button", press: act } }));
    page.surface.querySelector("button")!.click();
  };
  const open = () => void (opened = openGameWindow(VIEW_STYLE, launcherLayers));
  const close = () => opened?.close();
  expect(soundsOf(1_000, pressed(open))).toBe(1);
  expect(soundsOf(2_000, pressed(close))).toBe(1);
  expect(soundsOf(3_000, pressed(open))).toBe(1);
  expect(soundsOf(4_000, close)).toBe(1);
  page.close();
  clock.mockRestore();
});
