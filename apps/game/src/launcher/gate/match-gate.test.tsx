import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import * as standing from "../standing";
import { MatchGate, openMatchGate } from "./match-gate";

const GATE = "/g/0xa/5/map";

const standGateWhile = async (gateStands: boolean) => {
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
  const { page } = await openLauncherPage({ [GATE]: <MatchGate /> }, { at: GATE, width: 390 });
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
  expect(saysEntering(page)).toBe(true);
  await act(async () => openMatchGate());
  expect(saysEntering(page)).toBe(false);
  expect(standing.useStandingPlace.getState()).toMatchObject({ wanted: null, standing: null });
});
