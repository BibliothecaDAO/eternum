import { act } from "react";
import { useNavigate } from "react-router-dom";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import { MatchGate, openMatchGate } from "@/launcher/gate/match-gate";
import { PlacePage } from "@/launcher/place-page";
import { standMeadowBehindTheGate, useStandingPlace } from "@/launcher/standing";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { words } from "@/ui/design-system/kit/words";

import { foundingPlace } from "./founding";
import { gatePlace } from "./gate";
import { homePlace } from "./home";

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

it("waits for Home on the drawn mist, not on the opening screen, after a match its link opened before the gate stood", async () => {
  const standPlace = vi.fn<(stands: boolean) => void>();
  const covered = vi.fn<() => void>();
  vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => {
    settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: true });
    const screen = appScreen([]);
    screen.interface.renderCovered = covered;
    return Object.assign(screen, { standPlace });
  });
  const neverLoaded = () => new Promise<void>(() => {});
  const loadsGate = vi.spyOn(gatePlace, "load").mockImplementation(neverLoaded);
  const loadsHome = vi.spyOn(homePlace, "load").mockImplementation(neverLoaded);
  const places = { [GATE]: <Match />, "/": <PlacePage name="home" /> };
  const { page } = await openLauncherPage(places, { at: GATE, width: 390 });
  await vi.waitFor(() => expect(loadsGate).toHaveBeenCalled());
  expect(document.documentElement.dataset.bootCover).toBe("opening");
  expect(loadsHome).not.toHaveBeenCalled();
  await act(async () => openMatchGate());
  await act(async () => exitMatch());
  await vi.waitFor(() => expect(loadsHome).toHaveBeenCalled());
  await vi.waitFor(() => expect(covered).toHaveBeenCalled());
  expect(standPlace.mock.lastCall).toEqual([true]);
  expect(document.documentElement.dataset.bootCover).toBeUndefined();
  await vi.waitFor(() => expect(page.textContent!.toLowerCase()).toContain(words.launcherVictory.home.toLowerCase()));
});

it("lets the player out of the gate after 15 seconds when the meadow behind it never loads", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  vi.spyOn(appScreens, "openAppScreen").mockResolvedValue(appScreen([]));
  vi.spyOn(foundingPlace, "load").mockImplementation(() => new Promise<void>(() => {}));
  const leaves = vi.fn();
  void standMeadowBehindTheGate(() => true).then(leaves);
  await vi.waitFor(() => expect(foundingPlace.load).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(14_000);
  expect(leaves).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(leaves).toHaveBeenCalledOnce();
});
