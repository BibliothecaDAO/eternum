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
import { placeSign, signRect } from "./utils/labels/sign-place";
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
  signs.say("plot", new Vector3(), buildFace(labels.build, press), 70);
  frame();
  const first = placeOf(button);
  expect(said(button)!.style.pointerEvents).not.toBe("none");
  said(button)!.click();
  expect(press).toHaveBeenCalledOnce();
  camera.position.x = 2;
  frame();
  expect(placeOf(button).x).toBeLessThan(first.x);
  camera.position.x = 10.4;
  frame();
  expect(placeOf(button).x).toBe(8 / gameLayers.scale);
  expect(said(button)!.parentElement!.style.display).not.toBe("none");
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
const MINE = { mine: true, at: new Vector3() };
const THEIRS = { mine: false, at: new Vector3() };

it("writes a loss as strongly on either side, and the player's own gain in green", () => {
  const look = hudLook("frontier", false);
  const say = vi.spyOn(WorldWords.prototype, "say");
  const effects = new FXManager();
  effects.playTroopDiffFx(1, -102, { mine: true, at: new Vector3() });
  effects.playTroopDiffFx(2, -102, { mine: false, at: new Vector3() });
  effects.playTroopDiffFx(3, 102, { mine: true, at: new Vector3() });
  effects.update(0.5, camera);
  const tints = say.mock.calls.map(
    ([, , face]) => (face(look, { x: 0, y: 0, points: "down" }).children[0] as UiText).color,
  );
  effects.destroy();
  expect(tints).toEqual([look.tone.ink, look.tone.ink, look.tone.good]);
});

it("writes a loss in front of the plates, stepped aside from the one in its way, and lets it climb without another step", () => {
  const free = new FXManager();
  const shown = (effects: FXManager, seconds: number) => {
    effects.update(seconds, camera);
    drawInterfaceFrame();
    const { x, y } = placeOf("[data-troop-change]");
    return { x: x * gameLayers.scale, y: y * gameLayers.scale };
  };
  free.playTroopDiffFx(1, -250, MINE);
  const over = shown(free, 0.2);
  free.destroy();
  const plate = { x: over.x - 10, y: over.y, width: 64, height: 24 };
  const inItsWay = new FXManager(() => [plate]);
  inItsWay.playTroopDiffFx(1, -250, MINE);
  const beside = shown(inItsWay, 0.2);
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
  effects.playTroopDiffFx(1, -325, MINE);
  effects.playTroopDiffFx(2, -667, THEIRS);
  effects.update(1, camera);
  effects.playTroopDiffFx(1, -102, MINE);
  effects.update(0.5, camera);
  drawInterfaceFrame();
  const shown = [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  effects.destroy();
  expect(shown.toSorted()).toEqual(["-102", "-667"]);
});

it("leaves a loss to the fight that tells it: said at the blow, never at the row's change, and once", () => {
  const effects = new FXManager();
  const shownAfter = (seconds: number) => {
    effects.update(seconds, camera);
    drawInterfaceFrame();
    return [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  };
  const loss = effects.fightTells(1, { before: 1_700, after: 1_622 }, MINE);
  effects.playTroopDiffFx(1, -78, MINE);
  effects.playTroopDiffFx(2, -5, MINE);
  expect(shownAfter(0.2)).toEqual(["-5"]);
  loss.blow(HERE);
  expect(shownAfter(0.2).toSorted()).toEqual(["-5", "-78"]);
  loss.over();
  effects.playTroopDiffFx(1, -3, MINE);
  const after = shownAfter(0.2);
  effects.destroy();
  expect(after.toSorted()).toEqual(["-3", "-5"]);
});

it("keeps a fallen one's loss up while it falls, and takes it off as its fight is over", () => {
  const effects = new FXManager();
  const shown = () => {
    effects.update(0.2, camera);
    drawInterfaceFrame();
    return [...document.querySelectorAll("[data-troop-change]")].map((one) => one.textContent);
  };
  const loss = effects.fightTells(7, { before: 233, after: 0 }, THEIRS);
  loss.blow(HERE);
  expect(shown()).toEqual(["-233"]);
  loss.over();
  expect(shown()).toEqual([]);
  effects.destroy();
});

it("adds up what one place loses in one moment, and leaves to a fight only the loss it tells", () => {
  const effects = new FXManager();
  const loss = effects.fightTells(7, { before: 233, after: 0 }, THEIRS);
  effects.playTroopDiffFx(7, -40, THEIRS);
  effects.playTroopDiffFx(7, -218, THEIRS);
  effects.playTroopDiffFx(8, -40, THEIRS);
  effects.playTroopDiffFx(8, -25, THEIRS);
  const shown = () => {
    effects.update(0.2, camera);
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
    const loss = effects.fightTells(1, { before: 1_700, after: 1_622 }, MINE);
    loss.blow(step);
    loss.over();
    effects.update(0, camera);
    drawInterfaceFrame();
    return placeOf("[data-troop-change]");
  };
  const atHome = toldAt(HERE);
  const walkedUp = toldAt(new Vector3(0.6, 0, 0));
  effects.destroy();
  expect(walkedUp.x).toBeGreaterThan(atHome.x);
  expect(walkedUp.y).toBeCloseTo(atHome.y);
});

it("lets a change of troops climb a little from the figure it is told on", () => {
  const effects = new FXManager();
  effects.playTroopDiffFx(1, -108, MINE);
  const heightAfter = (seconds: number) => {
    effects.update(seconds, camera);
    drawInterfaceFrame();
    return placeOf("[data-troop-change]").y * gameLayers.scale;
  };
  const told = heightAfter(0);
  const climbed = heightAfter(1.6);
  effects.destroy();
  expect(told - climbed).toBeCloseTo(14);
});

it("floats an army's change of troops up over it, then takes it off; none while the map hides its effects", () => {
  const change = "[data-troop-change]";
  const effects = new FXManager();
  const frame = (seconds: number) => (effects.update(seconds, camera), drawInterfaceFrame());
  effects.playTroopDiffFx(1, 0, MINE);
  frame(0.1);
  expect(said(change)).toBeNull();

  effects.playTroopDiffFx(1, -1200, MINE);
  frame(0.1);
  expect(said(change)!.textContent).toBe("-1,200");
  const first = placeOf(change);
  frame(0.9);
  expect(placeOf(change).x).toBe(first.x);
  expect(placeOf(change).y).toBeLessThan(first.y);
  frame(1.1);
  expect(said(change)).toBeNull();

  effects.setVisible(false);
  effects.playTroopDiffFx(1, 40, MINE);
  frame(0.5);
  expect(said(change)).toBeNull();
  effects.destroy();
});

it("tells the troops a place stood with until the blow of each of its fights lands, or the fight is broken off", () => {
  const effects = new FXManager();
  const first = effects.fightTells(1, { before: 1_700, after: 1_622 }, MINE);
  const second = effects.fightTells(1, { before: 1_622, after: 1_500 }, MINE);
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

it("waits for the camera to settle before changing sides for a building", () => {
  const signs = new WorldWords();
  const button = `button[aria-label="${labels.build}"]`;
  const at = new Vector3();
  const farm = new Vector3(0, 0, -1.5);
  const frame = (moving: boolean) => {
    signs.follow(camera, moving);
    drawInterfaceFrame();
    return placeOf(button).y * gameLayers.scale;
  };
  signs.say("plot", at, buildFace(labels.build, vi.fn()), 72, [farm]);
  expect(frame(false)).toBeGreaterThan(450);
  camera.position.multiplyScalar(4);
  expect(frame(true)).toBeGreaterThan(450);
  expect(frame(false)).toBeLessThan(450);
  signs.dispose();
});

it("removes the whole Build target under a sheet and restores it without a camera move", () => {
  const signs = new WorldWords();
  const button = `button[aria-label="${labels.build}"]`;
  const frame = () => {
    signs.follow(camera);
    drawInterfaceFrame();
    return said(button)!.parentElement!.style.display;
  };
  signs.say("plot", new Vector3(), buildFace(labels.build, vi.fn()), 72);
  expect(frame()).not.toBe("none");
  markHudCovered(page.page, true);
  expect(frame()).toBe("none");
  markHudCovered(page.page, false);
  expect(frame()).not.toBe("none");
  signs.dispose();
});

it("places Build beside the plot when a farm and the bottom bar fill the vertical choices", () => {
  const anchor = { x: 180, y: 450 };
  const page = { width: 360, top: 0, bottom: 591 };
  const size = { width: 102, height: 44 };
  const bar = { x: 0, y: 500, width: 360, height: 91 };
  const farm = { x: 160, y: 380 };
  const choice = (others: (typeof farm)[]) => placeSign(anchor, 72, size, page, [farm, ...others], [bar]);
  const west = choice([]);
  expect(signRect(anchor, west, size, page)).toEqual({ x: 28, y: 428, ...size });
  expect(west.points).toBe("right");
  const east = choice([{ x: 80, y: 450 }]);
  expect(signRect(anchor, east, size, page)).toEqual({ x: 230, y: 428, ...size });
  expect(east.points).toBe("left");
});

it("keeps Build beside a notice and hides it only where there is no way round the notice", () => {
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
  signs.say("plot", new Vector3(), buildFace(labels.build, vi.fn()), 72);
  expect(frame(0, 100)).not.toBe("none");
  expect(placeOf(button).y * gameLayers.scale).toBeLessThan(450);
  expect(frame(0, 420)).not.toBe("none");
  expect(placeOf(button).y * gameLayers.scale).toBeGreaterThan(450);
  expect(frame(0, 600)).toBe("none");
  signs.dispose();
});

it("keeps the City workshop tappable after its open plot has moved under the lesson", () => {
  const anchor = { x: 135, y: 122 };
  const room = { width: 360, top: 160, bottom: 515 };
  const size = { width: 102, height: 44 };
  const workshop = { x: 144, y: 208 };
  const place = placeSign(anchor, 72, size, room, [workshop], []);
  const sign = signRect(anchor, place, size, room);
  expect(sign.y).toBeGreaterThan(room.top);
  expect(sign.x > workshop.x || sign.x + sign.width < workshop.x).toBe(true);
});

it("leaves all four building middles free unless the active opening lesson points to Build", () => {
  const signs = new WorldWords();
  const button = `button[aria-label="${labels.build}"]`;
  const frame = (moving = false) => {
    signs.follow(camera, moving);
    drawInterfaceFrame();
    return said(button)!.parentElement!.style.display;
  };
  camera.updateMatrixWorld();
  const at = (x: number, y: number) => new Vector3(x / 720, -y / 450, 0).unproject(camera);
  const buildings = [at(0, -72), at(0, 72), at(-100, 0), at(100, 0)];
  signs.say("plot", at(0, 0), buildFace(labels.build, vi.fn()), 72, buildings);
  expect(frame()).toBe("none");
  const lesson = document.createElement("section");
  lesson.dataset.tutorialDock = "barracks";
  lesson.dataset.tutorialStatus = "showing";
  page.page.append(lesson);
  tellHudRoomChanged();
  expect(frame()).not.toBe("none");
  lesson.dataset.tutorialStatus = "completed";
  tellHudRoomChanged();
  expect(frame()).toBe("none");
  camera.zoom = 2;
  camera.updateProjectionMatrix();
  expect(frame(true)).toBe("none");
  expect(frame()).not.toBe("none");
  signs.dispose();
});
