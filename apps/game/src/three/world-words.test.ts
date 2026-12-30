import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as gameModes from "@/config/game-modes";
import { drawInterfaceFrame } from "@/testing/drawn-frame";
import { openMatchPage } from "@/testing/match-page";
import { gameLayers } from "./game-ui/game-layers";
import { FXManager } from "./managers/fx-manager";
import { hudLook } from "./ui/hud-look";
import type { UiText } from "./ui/ui-node";
import { words as labels } from "@/ui/design-system/kit/words";
import { buildFace, hoveredBuildingFace, pausedFace } from "./utils/labels/hex-hover-label";

import { markHudCovered, HUD_NOTICE_MARK, tellHudRoomChanged } from "./utils/labels/hud-clearance";
import { WorldWords } from "./world-words";

let page: ReturnType<typeof openMatchPage>;
let camera: PerspectiveCamera;

beforeEach(() => {
  vi.spyOn(gameModes, "getGameModeId").mockReturnValue("frontier");
  window.matchMedia = ((query: string) => ({ matches: true, media: query })) as typeof window.matchMedia;
  window.innerHeight = 900;
  page = openMatchPage(1440);
  camera = new PerspectiveCamera(50, 1440 / 900, 0.1, 100);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);
});

afterEach(() => {
  page.close();
  vi.restoreAllMocks();
});

const said = (selector: string) => page.page.querySelector<HTMLElement>(selector);
const placeOf = (selector: string) => {
  const [, x, y] = /translate\(([-\d.]+)px, ?([-\d.]+)px\)/.exec(said(selector)!.parentElement!.style.transform)!;
  return { x: Number(x), y: Number(y) };
};
const PAUSED = '[data-label-type="paused"]';

it("says words over a place, moves them with the camera, and takes them off as they are dropped", () => {
  const words = new WorldWords();
  const frame = () => (words.follow(camera), drawInterfaceFrame());
  words.say("plot", new Vector3(0, 0, 0), pausedFace);
  frame();
  expect(said(PAUSED)!.textContent).toBe("Production paused");
  const first = placeOf(PAUSED);

  camera.position.x += 2;
  frame();
  expect(placeOf(PAUSED).x).toBeLessThan(first.x);

  words.hide();
  drawInterfaceFrame();
  expect(said(PAUSED)!.parentElement!.style.display).toBe("none");
  frame();
  expect(said(PAUSED)!.parentElement!.style.display).not.toBe("none");

  words.drop("plot");
  frame();
  expect(said(PAUSED)).toBeNull();
  words.dispose();
});

it("keeps Build over its plot and leaves the screen with it", () => {
  const signs = new WorldWords();
  const press = vi.fn();
  const frame = () => (signs.follow(camera), drawInterfaceFrame());
  const button = `button[aria-label="${labels.build}"]`;
  signs.say("plot", new Vector3(), buildFace(labels.build, press));
  frame();
  const first = placeOf(button);
  expect(first.x * gameLayers.scale).toBeCloseTo(696);
  expect(first.y * gameLayers.scale).toBeCloseTo(426);
  expect(said(button)!.style.pointerEvents).not.toBe("none");
  said(button)!.click();
  expect(press).toHaveBeenCalledOnce();
  camera.position.x = 2;
  frame();
  expect(placeOf(button).x).toBeLessThan(first.x);
  camera.position.x = 10.4;
  frame();
  expect(said(button)!.parentElement!.style.display).toBe("none");
  camera.position.x = 30;
  frame();
  expect(said(button)!.parentElement!.style.display).toBe("none");
  camera.position.x = 0;
  frame();
  expect(placeOf(button)).toEqual(first);
  expect(said(button)!.parentElement!.style.display).not.toBe("none");
  signs.dispose();
});

it("names the building under the pointer, as the playtest reads it", () => {
  const words = new WorldWords();
  words.say("hover", new Vector3(0, 0, 0), hoveredBuildingFace({ kind: "building", buildingName: "Old mill" }));
  words.follow(camera);
  drawInterfaceFrame();
  expect(said('[data-label-type="hex-hover"]')!.dataset.buildingName).toBe("Old mill");
  words.dispose();
});

const HERE = new Vector3();
const HOME = { mine: true, at: HERE };
const FOE = { mine: false, at: HERE };

it("colours the same loss from yellow to red by the fraction lost, keeping only friendly gains green", () => {
  const look = hudLook("frontier", false);
  const say = vi.spyOn(WorldWords.prototype, "say");
  const effects = new FXManager();
  effects.fightTells(1, { before: 1000, after: 900 }, HOME).blow(HERE);
  effects.fightTells(2, { before: 200, after: 100 }, FOE).blow(HERE);
  effects.playTroopDiffFx(3, { before: 100, after: 0 }, FOE);
  effects.playTroopDiffFx(4, { before: 0, after: 100 }, HOME);
  effects.playTroopDiffFx(5, { before: 500, after: 1000 }, FOE);
  effects.update(0.5, camera, false);
  const tints = say.mock.calls.map(([, , face]) => (face(look).children[0] as UiText).color);
  effects.destroy();
  const channels = tints.slice(0, 3).map((color) => color.slice(0, 3).map((value) => Math.round(value * 255)));
  expect(channels).toEqual([
    [255, 225, 77],
    [255, 154, 67],
    [255, 64, 53],
  ]);
  expect(tints.slice(3)).toEqual([look.tone.good, look.tone.ink]);
});

it.each([
  {
    source: "two guard slots",
    changes: [
      { before: 40, after: 30, slot: 0 },
      { before: 1000, after: 940, slot: 1 },
      { before: 940, after: 900, slot: 1 },
    ],
    before: 1040,
    after: 930,
  },
  {
    source: "one army",
    changes: [
      { before: 1000, after: 500 },
      { before: 500, after: 100 },
    ],
    before: 1000,
    after: 100,
  },
])(
  "counts each starting force once across consecutive losses from $source before a frame",
  ({ changes, before, after }) => {
    const effects = new FXManager();
    const say = vi.spyOn(WorldWords.prototype, "say");
    for (const change of changes) effects.playTroopDiffFx(1, change, HOME);
    effects.fightTells(2, { before, after }, FOE).blow(HERE);
    effects.update(0.1, camera, false);
    const look = hudLook("frontier", false);
    const losses = say.mock.calls.map(([, , face]) => face(look).children[0] as UiText);
    effects.destroy();
    const expected = String(after - before);
    expect(losses.map((loss) => loss.text)).toEqual([expected, expected]);
    expect(losses[0]!.color).toEqual(losses[1]!.color);
  },
);

it("writes a loss in front of the plates, stepped aside from the one in its way, and lets it climb without another step", () => {
  const free = new FXManager();
  const shown = (effects: FXManager, seconds: number) => {
    effects.update(seconds, camera, false);
    drawInterfaceFrame();
    const { x, y } = placeOf("[data-troop-change]");
    return { x: x * gameLayers.scale, y: y * gameLayers.scale };
  };
  free.playTroopDiffFx(1, { before: 2000, after: 1750 }, HOME);
  const over = shown(free, 0.3);
  free.destroy();
  const plate = { x: over.x - 10, y: over.y, width: 64, height: 24 };
  const inItsWay = new FXManager(() => [plate]);
  inItsWay.playTroopDiffFx(1, { before: 2000, after: 1750 }, HOME);
  const beside = shown(inItsWay, 0.3);
  const later = shown(inItsWay, 1);
  const depth = Number(said("[data-troop-change]")!.closest<HTMLElement>("[data-game-layer]")!.style.zIndex);
  inItsWay.destroy();

  expect(beside.x < plate.x || beside.x >= plate.x + plate.width).toBe(true);
  expect(later.x).toBe(beside.x);
  expect(later.y).toBeLessThan(beside.y);
  expect(depth).toBeGreaterThan(0);
});

it("ends an army's last change of troops when its next one comes, and leaves another army's", () => {
  const effects = new FXManager();
  effects.playTroopDiffFx(1, { before: 2000, after: 1675 }, HOME);
  effects.playTroopDiffFx(2, { before: 2000, after: 1333 }, HOME);
  effects.update(1, camera, false);
  effects.playTroopDiffFx(1, { before: 2000, after: 1898 }, HOME);
  effects.update(0.5, camera, false);
  drawInterfaceFrame();
  const shown = [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  effects.destroy();
  expect(shown.toSorted()).toEqual(["-102", "-667"]);
});

it("leaves a loss to the fight that tells it: said at the blow, never at the row's change, and once", () => {
  const effects = new FXManager();
  const shownAfter = (seconds: number) => {
    effects.update(seconds, camera, false);
    drawInterfaceFrame();
    return [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  };
  const loss = effects.fightTells(1, { before: 1_700, after: 1_622 }, HOME);
  effects.playTroopDiffFx(1, { before: 2000, after: 1922 }, HOME);
  effects.playTroopDiffFx(2, { before: 2000, after: 1995 }, HOME);
  expect(shownAfter(0.2)).toEqual(["-5"]);
  loss.blow(HERE);
  expect(shownAfter(0.2).toSorted()).toEqual(["-5", "-78"]);
  loss.over();
  effects.playTroopDiffFx(1, { before: 2000, after: 1997 }, HOME);
  const after = shownAfter(0.2);
  effects.destroy();
  expect(after.toSorted()).toEqual(["-3", "-5"]);
});

it("keeps a fallen one's loss up while it falls, and takes it off as its fight is over", () => {
  const effects = new FXManager();
  const shown = () => {
    effects.update(0.2, camera, false);
    drawInterfaceFrame();
    return [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  };
  const loss = effects.fightTells(7, { before: 233, after: 0 }, FOE);
  loss.blow(HERE);
  expect(shown()).toEqual(["-233"]);
  loss.over();
  expect(shown()).toEqual([]);
  effects.destroy();
});

it("adds up what one place loses in one moment, and leaves to a fight only the loss it tells", () => {
  const effects = new FXManager();
  const loss = effects.fightTells(7, { before: 233, after: 0 }, FOE);
  effects.playTroopDiffFx(7, { before: 2000, after: 1960 }, FOE);
  effects.playTroopDiffFx(7, { before: 2000, after: 1782 }, FOE);
  effects.playTroopDiffFx(8, { before: 2000, after: 1960 }, HOME);
  effects.playTroopDiffFx(8, { before: 2000, after: 1975 }, HOME);
  const shown = () => {
    effects.update(0.2, camera, false);
    drawInterfaceFrame();
    return [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent).toSorted();
  };
  expect(shown()).toEqual(["-25", "-65"]);
  loss.blow(HERE);
  const atTheBlow = shown();
  effects.destroy();
  expect(atTheBlow).toEqual(["-233", "-65"]);
});

it("tells a fight's loss as many steps from the place's own hex as its army has walked", () => {
  const effects = new FXManager();
  const toldAt = (step: Vector3) => {
    const loss = effects.fightTells(1, { before: 1_700, after: 1_622 }, HOME);
    loss.blow(step);
    loss.over();
    effects.update(0.01, camera, false);
    drawInterfaceFrame();
    return placeOf("[data-troop-change]");
  };
  const atHome = toldAt(HERE);
  const walkedUp = toldAt(new Vector3(0.6, 0, 0));
  effects.destroy();
  expect(walkedUp.x).toBeGreaterThan(atHome.x);
  expect(walkedUp.y).toBeCloseTo(atHome.y);
});

it("sizes each loss by the troops lost with a smaller ceiling on a phone", () => {
  const effects = new FXManager();
  const say = vi.spyOn(WorldWords.prototype, "say");
  for (const count of [42, 307, 2000, 10000]) effects.playTroopDiffFx(count, { before: count, after: 0 }, HOME);
  effects.update(0.5, camera, false);
  const sizes = (phone: boolean) =>
    say.mock.calls.map(([, , face]) => (face(hudLook("frontier", phone)).children[0] as UiText).style.size);
  expect(sizes(false)).toEqual([18, 22, 32, 32]);
  expect(sizes(true)).toEqual([18, 21, 28, 28]);
  effects.destroy();
});

it.each([false, true])("draws the heavy blow once and respects reduced motion (%s)", (reducedMotion) => {
  const effects = new FXManager();
  const say = vi.spyOn(WorldWords.prototype, "say");
  const loss = effects.fightTells(1, { before: 3000, after: 1000 }, HOME);
  loss.blow(HERE);
  const frame = (seconds: number) => {
    effects.update(seconds, camera, reducedMotion);
    drawInterfaceFrame();
    const transform = said("[data-troop-change]")!.parentElement!.style.transform;
    return {
      scale: Number(/scale\(([^)]+)\)/.exec(transform)![1]) * gameLayers.scale,
      y: placeOf("[data-troop-change]").y * gameLayers.scale,
    };
  };
  const hit = frame(0);
  const rebound = frame(0.15);
  const settled = frame(0.15);
  const end = frame(1.2);
  expect([hit.scale, rebound.scale, settled.scale, end.scale]).toEqual(reducedMotion ? [1, 1, 1, 1] : [1.4, 0.9, 1, 1]);
  expect(settled.y - end.y).toBeCloseTo(reducedMotion ? 0 : 22);
  expect(say).toHaveBeenCalledOnce();
  loss.over();
  effects.destroy();
});

it("floats an army's change of troops up over it, then takes it off; none while the map hides its effects", () => {
  const change = "[data-troop-change]";
  const effects = new FXManager();
  const frame = (seconds: number) => (effects.update(seconds, camera, false), drawInterfaceFrame());
  effects.playTroopDiffFx(1, { before: 2000, after: 2000 }, HOME);
  frame(0.1);
  expect(said(change)).toBeNull();

  effects.playTroopDiffFx(1, { before: 2000, after: 800 }, HOME);
  frame(0.3);
  expect(said(change)!.textContent).toBe("-1,200");
  const first = placeOf(change);
  frame(0.9);
  expect(placeOf(change).x).toBe(first.x);
  expect(placeOf(change).y).toBeLessThan(first.y);
  frame(1.1);
  expect(said(change)).toBeNull();

  effects.setVisible(false);
  effects.playTroopDiffFx(1, { before: 2000, after: 2040 }, HOME);
  frame(0.5);
  expect(said(change)).toBeNull();
  effects.destroy();
});

it("tells the troops a place stood with until the blow of each of its fights lands, or the fight is broken off", () => {
  const effects = new FXManager();
  const first = effects.fightTells(1, { before: 1_700, after: 1_622 }, HOME);
  const second = effects.fightTells(1, { before: 1_622, after: 1_500 }, HOME);
  const told = () => effects.troopsBeforeBlow(1)?.before;
  expect(told()).toBe(1_700);
  first.blow(HERE);
  expect(told()).toBe(1_622);
  first.over();
  expect(told()).toBe(1_622);
  second.over();
  expect(told()).toBeUndefined();
  effects.destroy();
});

it("removes the whole Build target under a sheet and restores it without a camera move", () => {
  const signs = new WorldWords();
  const button = `button[aria-label="${labels.build}"]`;
  const frame = () => {
    signs.follow(camera);
    drawInterfaceFrame();
    return said(button)!.parentElement!.style.display;
  };
  signs.say("plot", new Vector3(), buildFace(labels.build, vi.fn()));
  expect(frame()).not.toBe("none");
  markHudCovered(page.page, true);
  expect(frame()).toBe("none");
  markHudCovered(page.page, false);
  expect(frame()).not.toBe("none");
  signs.dispose();
});

it("never moves Build off its plot to avoid a notice", () => {
  const signs = new WorldWords();
  const button = `button[aria-label="${labels.build}"]`;
  const notice = document.createElement("div");
  for (const [key, value] of Object.entries(HUD_NOTICE_MARK)) notice.setAttribute(key, value);
  page.page.append(notice);
  const frame = (y: number, height: number) => {
    notice.getBoundingClientRect = () => new DOMRect(0, y, 1440, height);
    tellHudRoomChanged();
    signs.follow(camera);
    drawInterfaceFrame();
    return said(button)!.parentElement!.style.display;
  };
  signs.say("plot", new Vector3(), buildFace(labels.build, vi.fn()));
  expect(frame(0, 100)).not.toBe("none");
  expect(placeOf(button).y * gameLayers.scale).toBeCloseTo(426);
  expect(frame(0, 420)).not.toBe("none");
  expect(placeOf(button).y * gameLayers.scale).toBeCloseTo(426);
  expect(frame(0, 600)).toBe("none");
  signs.dispose();
});
