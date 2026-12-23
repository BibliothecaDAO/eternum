import { Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { AppScreen } from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { screen } from "@/testing/screen";

import type { Pose } from "./camera-pose";
import { Launcher } from "./launcher";
import type { PlaceFiles } from "./place";
import { Travel } from "./travel";

const REST: Pose = { target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 };

const appScreen = (drawn: Scene[]) =>
  ({
    compiler: {},
    travel: new Travel(() => false),
    isLost: false,
    standPlace: () => {},
    setLens: () => {},
    interface: {
      advance: () => {},
      prepareFrame: () => {},
      readyTravel: async () => {},
      showTravel: () => {},
      renderCovered: () => {},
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
  localStorage.clear();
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
  const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.goTo(shop);
  await launcher.goTo(home);
  drawn.length = 0;
  await vi.waitFor(() => expect(drawn).toContain(home.scene));
  expect([home, shop].map(({ load }) => load.mock.calls.length)).toEqual([1, 1]);
  expect([home, shop].map(({ built }) => built.mock.calls.length)).toEqual([1, 1]);
  expect([home, shop].map(({ shown }) => shown.mock.calls.length)).toEqual([2, 1]);
  expect(home.disposed).not.toHaveBeenCalled();
  launcher.leaveLand();
  expect([home, shop].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 1]);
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

it("shows only the last place asked for when several are pressed in one travel", async () => {
  settleQuality("balanced");
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  const reached = await Promise.all([launcher.goTo(shop), launcher.goTo(hall), launcher.goTo(shop)]);
  expect(reached.map((place) => place?.scene ?? null)).toEqual([null, null, shop.scene]);
  expect(hall.built).not.toHaveBeenCalled();
  launcher.leaveLand();
});

const nearOf = (...places: ReturnType<typeof placeOf>[]) => places.map((files) => async () => files);

it("has the places near the one shown standing before they are asked for", async () => {
  settleQuality("balanced");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.buildAhead(nearOf(shop, hall), () => false);
  expect(shop.load).not.toHaveBeenCalled();
  await launcher.buildAhead(nearOf(shop, hall), () => true);
  expect(shop.shown).not.toHaveBeenCalled();
  await launcher.goTo(shop);
  expect([shop, hall].map(({ built }) => built.mock.calls.length)).toEqual([1, 1]);
  expect(shop.shown).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
  expect(hall.disposed).toHaveBeenCalledTimes(1);
});

it.each(["low", "balanced"] as const)(
  "builds once a place pressed while it was being built ahead, on %s",
  async (quality) => {
    settleQuality(quality);
    const launcher = new Launcher(appScreen([]), "/emblem.png");
    const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
    await launcher.goTo(home);
    let isNear = true;
    let loaded = () => {};
    shop.load.mockImplementationOnce(() => new Promise<void>((done) => (loaded = done)));
    const ahead = launcher.buildAhead(nearOf(shop), () => isNear);
    await vi.waitFor(() => expect(shop.load).toHaveBeenCalled());
    isNear = false;
    const pressed = launcher.goTo(shop);
    loaded();
    expect((await pressed)?.scene).toBe(shop.scene);
    await ahead;
    expect(shop.built).toHaveBeenCalledTimes(1);
    launcher.leaveLand();
  },
);

it("loads a place once when it is pressed while it is being built ahead", async () => {
  settleQuality("balanced");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  const build = shop.build;
  let finish = () => {};
  const standing = new Promise<void>((done) => (finish = done));
  const building = vi.spyOn(shop, "build").mockImplementationOnce(async () => {
    await standing;
    return build();
  });
  const ahead = launcher.buildAhead(nearOf(shop), () => true);
  await vi.waitFor(() => expect(building).toHaveBeenCalled());
  const pressed = launcher.goTo(shop);
  finish();
  expect((await pressed)?.scene).toBe(shop.scene);
  await ahead;
  expect([shop.load, shop.built].map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
  launcher.leaveLand();
});

it("never gives back a place already seen to build one ahead", async () => {
  settleQuality("low");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(shop);
  await launcher.goTo(home);
  await launcher.buildAhead(nearOf(hall), () => true);
  expect([hall.built, shop.disposed, shop.built].map(({ mock }) => mock.calls.length)).toEqual([0, 0, 1]);
  launcher.leaveLand();
  expect([hall.load, hall.forget, shop.forget].map(({ mock }) => mock.calls.length)).toEqual([1, 1, 0]);
});

it("gives back a place never seen before the one just left", async () => {
  settleQuality("balanced");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, islands, gate, ...far] = Array.from({ length: 7 }, () => placeOf(() => {}));
  await launcher.goTo(home!);
  await launcher.buildAhead(nearOf(islands!, ...far), () => true);
  await launcher.goTo(islands!);
  await launcher.goTo(gate!);
  await launcher.goTo(home!);
  expect(home!.built).toHaveBeenCalledTimes(1);
  expect(far.map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 0, 0, 1]);
  launcher.leaveLand();
});

it("leaves the mist open when no place is drawn, as when a match was opened by its link", async () => {
  settleQuality("balanced");
  const screen = appScreen([]);
  const launcher = new Launcher(screen, "/emblem.png");
  await launcher.leavePlace();
  expect([screen.travel.rests, screen.travel.look.mist]).toEqual([true, 0]);
  await launcher.goTo(placeOf(() => {}));
  await launcher.leavePlace();
  expect([screen.travel.isCovered, screen.travel.look.mist]).toEqual([true, 1]);
  launcher.leaveLand();
});

it("lets the match open when it is ready before the gate stands", async () => {
  settleQuality("balanced");
  screen(true);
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
  const opened = vi.fn();
  void launcher.leavePlace().then(opened);
  gateIsBuilt();
  await arrived;
  await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
  launcher.leaveLand();
});
