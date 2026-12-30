import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { holdAtTheGate, useCrossing } from "@/launcher/gate/crossing";
import { MatchGate } from "@/launcher/gate/match-gate";
import { standMeadowBehindTheGate, useStandingPlace } from "@/launcher/standing";
import { useCountsAsOpen } from "@/launcher/windows/open-windows";
import { loadingPlace, mountBootShell, unmountBootShell } from "@/testing/boot-shell";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { words } from "@/ui/design-system/kit/words";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { lateLoads } from "@/utils/late-loads";

import { foundingPlace } from "./founding";
import { gamesPlace } from "./games";

const neverLoaded = () => new Promise<void>(() => {});

const GATE = "/g/0xa/5/map";

const settleOn = (device: "phone" | "computer", compilesShadersSynchronously: boolean) =>
  settleGraphics({
    look: BACKEND_LOOKS["webgl2-fallback"],
    compilesShadersSynchronously,
    isPhone: device === "phone",
  });

beforeEach(() => {
  mountBootShell();
  vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => appScreen([]));
});

afterEach(async () => {
  await leaveLauncherPages();
  unmountBootShell();
  await nextFrameOrTimeout();
  useStandingPlace.setState(useStandingPlace.getInitialState());
  useCrossing.setState(useCrossing.getInitialState());
  window.history.replaceState(null, "");
  vi.restoreAllMocks();
});

it.each([true, false])(
  "waits on the drawn mist and builds no gate on a phone, linking shaders one at a time: %s",
  async (compilesShadersSynchronously) => {
    settleOn("phone", compilesShadersSynchronously);
    const loadsGate = vi.spyOn(gamesPlace, "load").mockImplementation(neverLoaded);
    useStandingPlace.setState({ opened: true });
    await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390, gates: true });
    await vi.waitFor(() =>
      expect(useStandingPlace.getState()).toMatchObject({ wanted: "gate", standing: null, drawn: true }),
    );
    await vi.waitFor(() => expect(loadingPlace()).toBe(words.doorway.entering));
    expect(loadsGate).not.toHaveBeenCalled();
  },
);

it.each([
  { where: "on a computer", device: "computer", isHeld: false },
  { where: "on a phone that came from Games", device: "phone", isHeld: true },
] as const)("builds the gate $where while its match loads", async ({ device, isHeld }) => {
  settleOn(device, device === "phone");
  vi.spyOn(console, "error").mockImplementation(() => {});
  const loadsGate = vi.spyOn(gamesPlace, "load").mockRejectedValue(new Error("its files did not come"));
  useStandingPlace.setState({ opened: true });
  if (isHeld) holdAtTheGate("0xa:5");
  await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390, gates: true });
  await vi.waitFor(() => expect(loadsGate).toHaveBeenCalledTimes(1));
});

const Asks = () => {
  useCountsAsOpen();
  return null;
};

it("lifts the first screen of a phone's link onto the mist for a window the player must answer", async () => {
  settleOn("phone", true);
  await openLauncherPage(
    {
      [GATE]: (
        <>
          <MatchGate />
          <Asks />
        </>
      ),
    },
    { at: GATE, width: 390, gates: true },
  );
  await vi.waitFor(() => expect(useStandingPlace.getState()).toMatchObject({ opened: true, drawn: true }));
  expect(document.documentElement.dataset.bootCover).toBeUndefined();
});

it("lets the player out of the gate after 15 seconds when the meadow behind it never loads", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  onTestFinished(() => void vi.useRealTimers());
  settleOn("computer", false);
  vi.spyOn(foundingPlace, "load").mockImplementation(neverLoaded);
  const leaves = vi.fn();
  void standMeadowBehindTheGate(() => true).then(leaves);
  await vi.waitFor(() => expect(foundingPlace.load).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(14_000);
  expect(leaves).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(leaves).toHaveBeenCalledOnce();
});

it("sends a new player on a phone to the meadow at once, with nothing built behind the mist", async () => {
  settleOn("phone", true);
  const loadsMeadow = vi.spyOn(foundingPlace, "load").mockImplementation(neverLoaded);
  const loadedOnTheWay = await standMeadowBehindTheGate(() => true).then(() => loadsMeadow.mock.calls.length);
  expect(loadedOnTheWay).toBe(0);
});

it.each(["phone", "computer"] as const)(
  "lets a new player on a %s out of the gate when the launcher's files do not come",
  async (device) => {
    settleOn(device, true);
    vi.spyOn(lateLoads, "load").mockRejectedValue(new Error("the files did not come"));
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(standMeadowBehindTheGate(() => true)).resolves.toBeUndefined();
    expect(errors).toHaveBeenCalledTimes(1);
  },
);
