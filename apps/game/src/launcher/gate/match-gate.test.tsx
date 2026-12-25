import { act, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import * as standing from "../standing";
import { MatchGate, openMatchGate, useGateAsks } from "./match-gate";

const GATE = "/g/0xa/5/map";

const standGateWhile = async (gateStands: boolean, inFront: ReactNode = null) => {
  vi.spyOn(standing, "prepareNeighbours").mockReturnValue();
  vi.spyOn(standing, "enterPlace").mockImplementation(async (name) => {
    const place = { signAt: () => [180, 300] } as unknown as standing.StandingPlace["place"];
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
    { at: GATE, width: 390 },
  );
  return page;
};

afterEach(async () => {
  await leaveLauncherPages();
  standing.useStandingPlace.setState(standing.useStandingPlace.getInitialState());
  vi.restoreAllMocks();
});

const saysEntering = (page: Element) => page.textContent!.toLowerCase().includes(words.doorway.entering.toLowerCase());

it.each([
  ["before the gate stands, the gate skipped", false],
  ["once the gate stands", true],
])("opens a match that is ready %s", async (_when, gateStands) => {
  const page = await standGateWhile(gateStands);
  await vi.waitFor(() => expect(saysEntering(page)).toBe(true));
  await act(async () => openMatchGate());
  expect(saysEntering(page)).toBe(false);
  expect(standing.useStandingPlace.getState()).toMatchObject({ wanted: null, standing: null });
});

const Asks = () => (useGateAsks(true) ? <h2>{words.aspectStep.title}</h2> : null);

it("stays until the meadow stands behind it, then leaves the page to who asks", async () => {
  let stands = () => {};
  vi.spyOn(standing, "standMeadowBehindTheGate").mockImplementation(() => new Promise<void>((done) => (stands = done)));
  const page = await standGateWhile(true, <Asks />);
  expect([saysEntering(page), page.querySelector("h2")]).toEqual([true, null]);
  await act(async () => stands());
  expect([saysEntering(page), page.querySelector("h2")?.textContent]).toEqual([false, words.aspectStep.title]);
});
