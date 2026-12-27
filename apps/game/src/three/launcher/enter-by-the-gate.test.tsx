import { act } from "react";
import { Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { holdAtTheGate, openMatchGate, useCrossing } from "@/launcher/gate/crossing";
import { MatchGate } from "@/launcher/gate/match-gate";
import {
  buildMeadowBehindTheGate,
  dropStandingPlace,
  enterPlace,
  enterTheMatch,
  leavePlaces,
  showNothingBehindTheGate,
  useStandingPlace,
} from "@/launcher/standing";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { lateLoads } from "@/utils/late-loads";

import { foundingPlace } from "./founding";
import { gamesPlace } from "./games";
import { Launcher } from "./launcher";
import type { PlaceFiles } from "./place";

const GATE = "/g/0xa/5/map";

const neverArrives = () => new Promise<never>(() => {});
const fails = () => Promise.reject(new Error("its code did not come"));

const settleOn = (device: "phone" | "computer") =>
  settleGraphics({
    look: BACKEND_LOOKS["webgl2-fallback"],
    compilesShadersSynchronously: false,
    isPhone: device === "phone",
  });

beforeEach(() => {
  vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => appScreen([]));
});

afterEach(async () => {
  await leaveLauncherPages();
  await nextFrameOrTimeout();
  await showNothingBehindTheGate(() => true);
  useStandingPlace.setState(useStandingPlace.getInitialState());
  useCrossing.setState(useCrossing.getInitialState());
  vi.restoreAllMocks();
});

const standsWith = (files: PlaceFiles) => {
  const place = {
    scene: new Scene(),
    stand: () => ({ target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 }) as const,
    signAt: () => [180, 300],
    tell: () => {},
    shown: () => {},
    advance: () => {},
    dispose: () => {},
  };
  vi.spyOn(files, "load").mockResolvedValue();
  vi.spyOn(files, "build").mockResolvedValue(place as never);
};

it.each([
  { device: "phone", shown: "nothing yet", waitsInTheMist: true },
  { device: "phone", shown: "its Realm", waitsInTheMist: false },
  { device: "computer", shown: "nothing yet", waitsInTheMist: false },
] as const)(
  "on a $device whose held gate shows $shown, Enter waits in the mist: $waitsInTheMist",
  async ({ device, shown, waitsInTheMist }) => {
    settleOn(device);
    standsWith(gamesPlace);
    const mist = vi.spyOn(Launcher.prototype, "waitInTheMist");
    useStandingPlace.setState({ opened: true });
    holdAtTheGate("0xa:5");
    await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390 });
    await vi.waitFor(() => expect(useStandingPlace.getState().standing?.name).toBe("gate"));
    if (shown === "its Realm") await act(async () => openMatchGate());
    await act(async () => enterTheMatch());
    await act(nextFrameOrTimeout);
    expect(mist.mock.calls.length).toBe(waitsInTheMist ? 1 : 0);
  },
);

it.each([
  { device: "phone", code: "is on its way", arrives: neverArrives, trouble: null },
  { device: "phone", code: "does not come", arrives: fails, trouble: "failed" },
  { device: "computer", code: "is on its way", arrives: neverArrives, trouble: null },
  { device: "computer", code: "does not come", arrives: fails, trouble: "failed" },
] as const)(
  "closes the mist on a $device while the code of the next place $code",
  async ({ device, arrives, trouble }) => {
    settleOn(device);
    standsWith(gamesPlace);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const mist = vi.spyOn(Launcher.prototype, "waitInTheMist");
    useStandingPlace.setState({ opened: true });
    await enterPlace("games");
    vi.spyOn(lateLoads, "load").mockImplementation(arrives);
    void enterPlace("victory");
    await vi.waitFor(() =>
      expect([mist.mock.calls.length, useStandingPlace.getState()]).toMatchObject([1, { standing: null, trouble }]),
    );
    leavePlaces();
  },
);

it.each([
  { behind: "nothing yet", waitsInTheMist: true },
  { behind: "the meadow a Realm is founded on", waitsInTheMist: false },
] as const)(
  "on a phone whose Games shows $behind, an Enter waits in the mist: $waitsInTheMist",
  async ({ behind, waitsInTheMist }) => {
    settleOn("phone");
    standsWith(gamesPlace);
    standsWith(foundingPlace);
    const mist = vi.spyOn(Launcher.prototype, "waitInTheMist");
    useStandingPlace.setState({ opened: true });
    await enterPlace("games");
    if (behind !== "nothing yet") await buildMeadowBehindTheGate(() => true);
    dropStandingPlace();
    await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390 });
    await vi.waitFor(() =>
      expect([mist.mock.calls.length, useStandingPlace.getState().standing?.name ?? null]).toEqual(
        waitsInTheMist ? [1, null] : [0, "gate"],
      ),
    );
    await act(nextFrameOrTimeout);
    expect(mist.mock.calls.length).toBe(waitsInTheMist ? 1 : 0);
  },
);
