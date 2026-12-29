import { act, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { loadingPlace, mountBootShell } from "@/testing/boot-shell";
import { leaveLauncherPages, openLauncherPage, pressEscape, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import * as standing from "../standing";
import { smallWindow, windowBanner } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";
import { holdAtTheGate, letGoOfTheGate, openMatchGate, useCrossing } from "./crossing";
import { MatchGate, useGateAsks } from "./match-gate";

const GATE = "/g/0xa/5/map";

const standGateWhile = async (gateStands: boolean, inFront: ReactNode = null, ownHistory = false) => {
  mountBootShell();
  vi.spyOn(standing, "prepareNeighbours").mockReturnValue();
  vi.spyOn(standing, "enterPlace").mockImplementation(async (name) => {
    const place = {
      signAt: () => [180, 300],
      tell: () => {},
      turnTo: () => {},
    } as unknown as standing.StandingPlace["place"];
    standing.useStandingPlace.setState({
      wanted: name,
      standing: gateStands ? { name, place } : null,
      drawn: true,
      opened: true,
    });
  });
  const { page } = await openLauncherPage(
    {
      [GATE]: (
        <>
          <MatchGate />
          {inFront}
        </>
      ),
    },
    { at: GATE, width: 390, ownHistory, gates: true },
  );
  return page;
};

afterEach(async () => {
  await leaveLauncherPages();
  document.getElementById("boot-shell")!.remove();
  document.documentElement.style.removeProperty("--boot-share");
  standing.useStandingPlace.setState(standing.useStandingPlace.getInitialState());
  letGoOfTheGate();
  useCrossing.setState(useCrossing.getInitialState());
  vi.restoreAllMocks();
});

const saysEntering = () => loadingPlace() === words.doorway.entering;

it.each([
  ["before the gate stands, the gate skipped", false],
  ["once the gate stands", true],
])("opens a match that is ready %s", async (_when, gateStands) => {
  await standGateWhile(gateStands);
  await vi.waitFor(() => expect(saysEntering()).toBe(true));
  await act(async () => openMatchGate());
  expect(saysEntering()).toBe(false);
  expect(standing.useStandingPlace.getState()).toMatchObject({ wanted: null, standing: null });
});

const Asks = () => (useGateAsks(true) ? <h2>{words.aspectStep.title}</h2> : null);

it("stays until the meadow stands behind it, then leaves the page to who asks", async () => {
  let stands = () => {};
  vi.spyOn(standing, "standMeadowBehindTheGate").mockImplementation(() => new Promise<void>((done) => (stands = done)));
  const page = await standGateWhile(true, <Asks />);
  expect([saysEntering(), page.querySelector("h2")]).toEqual([true, null]);
  await act(async () => stands());
  expect([saysEntering(), page.querySelector("h2")?.textContent]).toEqual([false, words.aspectStep.title]);
});

const Retry = () => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "realm"),
      title: words.tryAgain,
      close: () => {},
      body: () => [],
    }),
  );
  return null;
};

it("uncovers the retry prompt while entry is waiting", async () => {
  const page = await standGateWhile(true, <Retry />);
  expect(page.textContent).toContain(words.tryAgain);
  expect(document.documentElement.dataset.bootCover).toBeUndefined();
});

const isPlaceShown = () => standing.useStandingPlace.getState().wanted === "gate";

it("holds a match that is ready until Enter is pressed, and never says it is entering before that", async () => {
  holdAtTheGate("0xa:5");
  await standGateWhile(true);
  await act(async () => openMatchGate());
  expect([isPlaceShown(), saysEntering()]).toEqual([true, false]);
  await act(async () => letGoOfTheGate());
  await vi.waitFor(() => expect(isPlaceShown()).toBe(false));
});

it("says it is entering when Enter is pressed before the match is ready, then walks in by itself", async () => {
  holdAtTheGate("0xa:5");
  await standGateWhile(true);
  await act(async () => letGoOfTheGate());
  await vi.waitFor(() => expect(saysEntering()).toBe(true));
  expect(isPlaceShown()).toBe(true);
  await act(async () => openMatchGate());
  await vi.waitFor(() => expect(isPlaceShown()).toBe(false));
});

it("opens the match of another link at once, whatever game was held before", async () => {
  holdAtTheGate("0xa:6");
  window.history.pushState(null, "");
  await standGateWhile(true);
  await act(async () => openMatchGate());
  await vi.waitFor(() => expect(isPlaceShown()).toBe(false));
});

it("goes Home on Escape from a held match", async () => {
  holdAtTheGate("0xa:5");
  const page = await standGateWhile(true);
  await act(async () => openMatchGate());
  await pressEscape();
  await settled(() => expect(page.querySelector("[data-where]")?.textContent).toBe(HOME_PATH));
  expect(useCrossing.getState().crossing).not.toBe("crossed");
});

it("waits for Enter again when Back returns to a gate that was left", async () => {
  window.history.pushState(null, "", GATE);
  holdAtTheGate("0xa:5");
  const page = await standGateWhile(true, null, true);
  await pressEscape();
  await settled(() => expect(page.querySelector("[data-where]")?.textContent).toBe(HOME_PATH));
  await act(async () => window.history.back());
  await settled(() => expect(isPlaceShown()).toBe(true));
  await act(async () => openMatchGate());
  expect([isPlaceShown(), saysEntering()]).toEqual([true, false]);
  await act(async () => letGoOfTheGate());
  await vi.waitFor(() => expect(isPlaceShown()).toBe(false));
});
