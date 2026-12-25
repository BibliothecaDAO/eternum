import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MatchGate } from "@/launcher/gate/match-gate";
import { useStandingPlace } from "@/launcher/standing";
import { useCountsAsOpen } from "@/launcher/windows/open-windows";
import { appScreen } from "@/testing/app-screen";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import * as appScreens from "@/three/app-screen";
import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";
import { words } from "@/ui/design-system/kit/words";
import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";

import { gatePlace } from "./gate";

const neverLoaded = () => new Promise<void>(() => {});

const GATE = "/g/0xa/5/map";

const settleOn = (device: "phone" | "computer", compilesShadersSynchronously: boolean) =>
  settleGraphics({
    look: BACKEND_LOOKS["webgl2-fallback"],
    compilesShadersSynchronously,
    isPhone: device === "phone",
  });

beforeEach(() => {
  vi.spyOn(appScreens, "openAppScreen").mockImplementation(async () => appScreen([]));
});

afterEach(async () => {
  await leaveLauncherPages();
  await nextFrameOrTimeout();
  useStandingPlace.setState(useStandingPlace.getInitialState());
  vi.restoreAllMocks();
});

it.each([true, false])(
  "waits on the drawn mist and builds no gate on a phone, linking shaders one at a time: %s",
  async (compilesShadersSynchronously) => {
    settleOn("phone", compilesShadersSynchronously);
    const loadsGate = vi.spyOn(gatePlace, "load").mockImplementation(neverLoaded);
    useStandingPlace.setState({ opened: true });
    const { page } = await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390 });
    await vi.waitFor(() =>
      expect(useStandingPlace.getState()).toMatchObject({ wanted: "gate", standing: null, drawn: true }),
    );
    await vi.waitFor(() => expect(page.textContent!.toLowerCase()).toContain(words.doorway.entering.toLowerCase()));
    expect(loadsGate).not.toHaveBeenCalled();
  },
);

it("builds the gate on a computer while its match loads", async () => {
  settleOn("computer", false);
  const loadsGate = vi.spyOn(gatePlace, "load").mockImplementation(neverLoaded);
  useStandingPlace.setState({ opened: true });
  await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE });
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
    { at: GATE, width: 390 },
  );
  await vi.waitFor(() => expect(useStandingPlace.getState()).toMatchObject({ opened: true, drawn: true }));
  expect(document.documentElement.dataset.bootCover).toBeUndefined();
});
