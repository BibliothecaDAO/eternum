// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import * as gameModes from "@/config/game-modes";
import { drawInterfaceFrame } from "@/testing/drawn-frame";
import { openMatchPage } from "@/testing/match-page";
import { FXManager } from "./managers/fx-manager";
import { hoveredBuildingFace, pausedFace } from "./utils/labels/hex-hover-label";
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

it("names the building under the pointer, as the playtest reads it", () => {
  const words = new WorldWords();
  words.say("hover", new Vector3(0, 0, 0), hoveredBuildingFace({ kind: "building", buildingName: "Barracks" }));
  words.follow(camera);
  drawInterfaceFrame();
  expect(said('[data-label-type="hex-hover"]')!.dataset.buildingName).toBe("Barracks");
  words.dispose();
});

it("floats an army's change of troops up and aside, then takes it off; none while the map hides its effects", () => {
  const change = "[data-troop-change]";
  const effects = new FXManager();
  const frame = (seconds: number) => (effects.update(seconds, camera), drawInterfaceFrame());
  effects.playTroopDiffFx(0, 0, 0, 0);
  frame(0.1);
  expect(said(change)).toBeNull();

  effects.playTroopDiffFx(-1200, 0, 0, 0);
  frame(0.1);
  expect(said(change)!.textContent).toBe("-1,200");
  const first = placeOf(change);
  frame(0.9);
  expect(placeOf(change).x).toBeGreaterThan(first.x);
  expect(placeOf(change).y).toBeLessThan(first.y);
  frame(1.1);
  expect(said(change)).toBeNull();

  effects.setVisible(false);
  effects.playTroopDiffFx(40, 0, 0, 0);
  frame(0.5);
  expect(said(change)).toBeNull();
  effects.destroy();
});
