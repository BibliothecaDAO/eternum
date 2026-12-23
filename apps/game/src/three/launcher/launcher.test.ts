import { Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AppScreen } from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { screen } from "@/testing/screen";

import type { Pose } from "./camera-walk";
import { Launcher } from "./launcher";
import type { PlaceFiles } from "./place";

const REST: Pose = { target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 };

const appScreen = (drawn: Scene[]) =>
  ({
    compiler: {},
    isLost: false,
    standPlace: () => {},
    setLens: () => {},
    interface: {
      advance: () => {},
      prepareFrame: () => {},
      renderFrame: ({ mainScene }: { mainScene: Scene }) => drawn.push(mainScene),
    },
  }) as unknown as AppScreen;

const placeOf = (advance: () => void) => {
  const scene = new Scene();
  const load = vi.fn(async () => {});
  const built = vi.fn();
  const disposed = vi.fn();
  const shown = vi.fn();
  return {
    scene,
    built,
    disposed,
    shown,
    load,
    forget: vi.fn(),
    build: async () => {
      built();
      return {
        scene,
        stand: () => REST,
        leaveTo: () => ({ pose: { ...REST, distance: 5 }, seconds: 1 }),
        shown,
        advance,
        dispose: disposed,
      };
    },
  } satisfies PlaceFiles & Record<string, unknown>;
};

beforeEach(() => {
  screen(true);
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("draws the next place after a place failed in one frame", async () => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const failure = new Error("a shader build failed once");
  let frames = 0;
  const failing = placeOf(() => {
    frames += 1;
    if (frames > 1) throw failure;
  });
  const next = placeOf(() => {});
  await launcher.goTo(failing);
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith("launcher_place_failed", failure));
  void launcher.goTo(next);
  await vi.waitFor(() => expect(drawn).toContain(next.scene));
  launcher.leaveLand();
});

const settleQuality = (quality: "low" | "balanced") => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  settleGraphics({
    look: { ...BACKEND_LOOKS["webgl2-fallback"], startingQuality: quality },
    compilesShadersSynchronously: false,
    isPhone: false,
  });
};

it("goes back to a place already seen at once, never loading or building it again", async () => {
  settleQuality("balanced");
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.goTo(shop);
  await launcher.goTo(home);
  drawn.length = 0;
  await vi.waitFor(() => expect(drawn).toContain(home.scene));
  const near = [shop, hall].map((files) => async () => files);
  await launcher.loadAhead(near, () => false);
  expect(hall.load).not.toHaveBeenCalled();
  await launcher.loadAhead(near, () => true);
  expect(hall.load).toHaveBeenCalledTimes(1);
  expect([home, shop].map(({ load }) => load.mock.calls.length)).toEqual([1, 1]);
  expect(home.built).toHaveBeenCalledTimes(1);
  expect([home, shop].map(({ shown }) => shown.mock.calls.length)).toEqual([2, 1]);
  expect(home.disposed).not.toHaveBeenCalled();
  launcher.leaveLand();
  expect([home, shop].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 1]);
  expect(hall.forget).toHaveBeenCalledTimes(1);
});

it("holds two places on Low, giving back the one left longest ago before it builds the next", async () => {
  settleQuality("low");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.goTo(shop);
  await launcher.goTo(home);
  await launcher.goTo(hall);
  expect([home, shop, hall].map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 1, 0]);
  launcher.leaveLand();
});

it("lets the match open when it is ready before the gate stands", async () => {
  settleQuality("balanced");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [islands, gate] = [placeOf(() => {}), placeOf(() => {})];
  let gateIsBuilt = () => {};
  const built = new Promise<void>((resolve) => (gateIsBuilt = resolve));
  const build = async () => {
    await built;
    return gate.build();
  };
  await launcher.goTo(islands);
  const arrived = launcher.goTo({ ...gate, build });
  await vi.waitFor(() => expect(gate.load).toHaveBeenCalledTimes(1));
  const opened = launcher.walkOut().then(() => "opened");
  gateIsBuilt();
  await arrived;
  const late = new Promise((resolve) => setTimeout(resolve, 3000, "never opened"));
  expect(await Promise.race([opened, late])).toBe("opened");
  launcher.leaveLand();
});
