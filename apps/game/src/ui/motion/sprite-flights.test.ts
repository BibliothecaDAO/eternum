import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as gameModes from "@/config/game-modes";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { seeInterfaceFrame } from "@/testing/seen-frame";
import { gameLayers } from "@/three/game-ui/game-layers";

import { flySprites, riseSprite } from "./sprite-flights";

const TILE = { x: 100, y: 600 };
const COIN = "/labor.png";
const WHOLE_FLIGHT_MS = 2_000;

const counterAt = (left: number, top: number): Element => {
  const counter = document.createElement("span");
  counter.getBoundingClientRect = () => new DOMRect(left, top, 20, 20);
  return counter;
};
const coins = () => seeInterfaceFrame().pictures.filter(({ url }) => url === COIN);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance", "requestAnimationFrame", "cancelAnimationFrame"] });
  vi.spyOn(gameModes, "getGameModeId").mockReturnValue("frontier");
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;
  useWorldAppearanceStore.setState({ reducedMotion: false });
  standGameInterfaceInTestPage();
});
afterEach(() => {
  vi.advanceTimersByTime(WHOLE_FLIGHT_MS);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("flies a coin from its tile to the counter, tells the landing once, and leaves nothing behind", () => {
  const layersBefore = gameLayers.shown.length;
  const landed = vi.fn();
  flySprites({ from: TILE, to: counterAt(290, 10), icon: COIN, count: 1, popMs: 200, onArrive: landed });
  vi.advanceTimersByTime(200);
  const [found] = coins();
  expect(found!.x).toBeCloseTo(TILE.x - 12, 0);
  expect(found!.y).toBeCloseTo(TILE.y, 0);
  expect(found!.strength).toBeCloseTo(1, 1);

  vi.advanceTimersByTime(480);
  expect(landed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(40);
  expect(landed).toHaveBeenCalledOnce();
  const [home] = coins();
  expect([home!.x, home!.y]).toEqual([expect.closeTo(300, 0), expect.closeTo(20, 0)]);

  vi.advanceTimersByTime(200);
  expect(coins()).toHaveLength(0);
  expect(gameLayers.shown).toHaveLength(layersBefore);
  expect(landed).toHaveBeenCalledOnce();
});

it("never rises past a counter above its tile", () => {
  flySprites({ from: TILE, to: counterAt(290, 10), icon: COIN, count: 1 });
  const heights = Array.from({ length: 20 }, () => {
    vi.advanceTimersByTime(25);
    return coins()[0]?.y ?? 20;
  });
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(20);
  expect(heights).toEqual(heights.toSorted((one, other) => other - one));
});

it("sends a payout as a stream, one coin after the other", () => {
  flySprites({ from: TILE, to: counterAt(290, 10), icon: COIN, count: 4 });
  vi.advanceTimersByTime(30);
  expect(coins()).toHaveLength(2);
  vi.advanceTimersByTime(60);
  expect(coins()).toHaveLength(4);
});

it("lands at once for a player who wants less motion", () => {
  useWorldAppearanceStore.setState({ reducedMotion: true });
  const landed = vi.fn();
  flySprites({ from: TILE, to: counterAt(290, 10), icon: COIN, count: 4, onArrive: landed });
  expect(landed).toHaveBeenCalledOnce();
  expect(coins()).toHaveLength(0);
});

it("raises a find from its tile and lets it go", () => {
  riseSprite({ at: TILE, icon: COIN, label: "+91" });
  vi.advanceTimersByTime(200);
  expect(coins()[0]!.y).toBeCloseTo(TILE.y, 0);
  vi.advanceTimersByTime(700);
  const [risen] = coins();
  expect(risen!.x).toBeCloseTo(TILE.x, 0);
  expect(risen!.y).toBeLessThan(TILE.y - 20);
  expect(risen!.strength).toBeLessThan(0.7);
  vi.advanceTimersByTime(200);
  expect(coins()).toHaveLength(0);
});

it("under Reduced motion shows the find where it was found, then lets it go without moving", () => {
  useWorldAppearanceStore.setState({ reducedMotion: true });
  riseSprite({ at: TILE, icon: COIN, label: "+91" });
  for (const ms of [16, 400, 450]) {
    vi.advanceTimersByTime(ms);
    expect(coins()).toEqual([
      { url: COIN, x: expect.closeTo(TILE.x, 5), y: expect.closeTo(TILE.y, 5), size: 22, strength: 1 },
    ]);
  }
  vi.advanceTimersByTime(200);
  expect(coins()).toHaveLength(0);
});
