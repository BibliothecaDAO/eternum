import { act } from "react";
import { useNavigate } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { openMatchGate } from "@/launcher/gate/crossing";
import { MatchGate } from "@/launcher/gate/match-gate";
import { PlacePage } from "@/launcher/place-page";
import { useStandingPlace } from "@/launcher/standing";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { words } from "@/ui/design-system/kit/words";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";

import { gamesPlace } from "./games";
import { homePlace } from "./home";

const neverLoaded = () => new Promise<void>(() => {});

const GATE = "/g/0xa/5/map";

let exitMatch: () => void;

const Match = () => {
  const navigate = useNavigate();
  exitMatch = () => navigate("/");
  return <MatchGate />;
};

afterEach(async () => {
  await leaveLauncherPages();
  useStandingPlace.setState(useStandingPlace.getInitialState());
  vi.restoreAllMocks();
});

it("keeps the first screen of a phone's link until the match stands, draws and builds nothing meanwhile, and waits for Home on the mist after it", async () => {
  const standPlace = vi.fn<(stands: boolean) => void>();
  const covered = vi.fn<() => void>();
  const opensScreen = vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => {
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true });
    const screen = appScreen([]);
    screen.interface.renderCovered = covered;
    return Object.assign(screen, { standPlace });
  });
  const loadsGate = vi.spyOn(gamesPlace, "load").mockImplementation(neverLoaded);
  const loadsHome = vi.spyOn(homePlace, "load").mockImplementation(neverLoaded);
  const places = { [GATE]: <Match />, "/": <PlacePage name="home" /> };
  const { page } = await openLauncherPage(places, { at: GATE, width: 390, gates: true });
  await vi.waitFor(() => expect(opensScreen).toHaveBeenCalled());
  await act(nextFrameOrTimeout);
  expect(document.documentElement.dataset.bootCover).toBe("opening");
  expect([covered, loadsGate, loadsHome].map(({ mock }) => mock.calls.length)).toEqual([0, 0, 0]);
  await act(async () => openMatchGate());
  await vi.waitFor(() => expect(document.documentElement.dataset.bootCover).toBeUndefined());
  await act(async () => exitMatch());
  await vi.waitFor(() => expect(loadsHome).toHaveBeenCalled());
  await vi.waitFor(() => expect(covered).toHaveBeenCalled());
  expect(standPlace.mock.lastCall).toEqual([true]);
  expect(document.documentElement.dataset.bootCover).toBeUndefined();
  await vi.waitFor(() =>
    expect(page.querySelector('[role="meter"]')?.getAttribute("aria-label")).toBe(words.launcherVictory.home),
  );
});
