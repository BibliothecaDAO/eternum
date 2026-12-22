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

const placeOf = (advance: () => void): PlaceFiles & { scene: Scene } => {
  const scene = new Scene();
  return {
    scene,
    load: async () => {},
    build: async () => ({
      scene,
      stand: () => REST,
      leaveTo: () => ({ pose: { ...REST, distance: 5 }, seconds: 1 }),
      advance,
      dispose: () => {},
    }),
  };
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
  const failing = placeOf(() => {
    throw failure;
  });
  const next = placeOf(() => {});
  await launcher.goTo(failing);
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith("launcher_place_failed", failure));
  expect(await Promise.race([launcher.goTo(next), new Promise((late) => setTimeout(late, 3000, "stuck"))])).not.toBe(
    "stuck",
  );
  await vi.waitFor(() => expect(drawn).toContain(next.scene));
  launcher.leaveLand();
});
