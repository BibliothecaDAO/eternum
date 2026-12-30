import { act } from "react";
import { Scene } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { PlacePage } from "@/launcher/place-page";
import { useStandingPlace } from "@/launcher/standing";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { words } from "@/ui/design-system/kit/words";

import { homePlace } from "./home";
import type { Pose } from "./camera-pose";
import { greatHall } from "./hall";
import { Launcher } from "./launcher";

afterEach(async () => {
  await leaveLauncherPages();
  useStandingPlace.setState(useStandingPlace.getInitialState());
  vi.restoreAllMocks();
});

const homeStand: Pose = { target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 };

it("stays over Home until Home's bar is drawn with all its pictures", async () => {
  let isDrawn = () => {};
  vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => {
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: true });
    const screen = appScreen([]);
    screen.interface.drawnWhole = () => new Promise<void>((resolve) => (isDrawn = resolve));
    return screen;
  });
  vi.spyOn(Launcher.prototype, "prepareCovered").mockResolvedValue();
  vi.spyOn(homePlace, "load").mockResolvedValue();
  vi.spyOn(homePlace, "build").mockResolvedValue({
    scene: new Scene(),
    stand: () => homeStand,
    shown: () => {},
    advance: () => {},
    dispose: () => {},
    wear: async () => {},
    dress: () => {},
    fly: () => {},
    look: () => {},
    skinsPose: () => homeStand,
    turn: () => {},
    faceFront: () => {},
    keepClear: () => {},
    under: () => null,
    light: () => {},
    point: () => {},
    standTowers: () => {},
    standPlayers: () => {},
    feet: () => [],
    hall: greatHall(true, { before: homeStand, threshold: homeStand }),
  });
  const { page } = await openLauncherPage({ "/": <PlacePage name="home" /> }, { at: "/", width: 390 });
  await vi.waitFor(() => expect(page.innerHTML).toContain(words.placeBar.shop));
  expect(document.documentElement.dataset.bootCover).toBe("opening");
  await act(async () => isDrawn());
  await vi.waitFor(() => expect(document.documentElement.dataset.bootCover).toBeUndefined());
});
