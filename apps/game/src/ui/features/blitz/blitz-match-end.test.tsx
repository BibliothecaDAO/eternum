import { setActiveGame } from "@/runtime/world/store";
import { ENDGAME_SEQUENCE, gameEndTimeline, skipGameEnd } from "@/three/effects/endgame/sequence";
import { words } from "@/ui/design-system/kit/words";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom";
import { afterEach, beforeEach, expect, it } from "vitest";

import { BlitzMatchEnd } from "./blitz-match-end";

const BLITZ = { chainId: "0xa", gameId: 5, name: "blitz-20261216-1200-1" };

const ResultsPage = () => <p data-testid="results">{useParams().id}</p>;

let host: HTMLDivElement;
let root: Root;

const play = async (finished: boolean) => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/g/0xa/5/map"]}>
        <Routes>
          <Route path="/g/:chain/:game/*" element={<BlitzMatchEnd finished={finished} />} />
          <Route path="/results/:id" element={<ResultsPage />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
};
const drawVeil = async (ended: boolean, seconds: number) =>
  act(async () => void gameEndTimeline.observe(BLITZ.gameId, ended, seconds));
const resultsOpened = () => host.querySelector('[data-testid="results"]')?.textContent ?? null;
const saysTheResultsOpen = () => host.querySelector('[role="status"]')?.textContent === words.topBar.resultsSoon;

beforeEach(() => {
  gameEndTimeline.reset();
  setActiveGame(BLITZ);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  gameEndTimeline.reset();
});

it("opens this match's results by itself once the veil has played, when the match ends while the player is in it", async () => {
  await play(false);
  await drawVeil(false, 0);
  expect(host.textContent).toBe("");
  await play(true);
  await drawVeil(true, 0.1);
  expect(saysTheResultsOpen()).toBe(true);
  await drawVeil(true, ENDGAME_SEQUENCE.duration - 1);
  expect(resultsOpened()).toBeNull();
  await drawVeil(true, 1);
  expect(resultsOpened()).toBe("0xa-5");
});

it("opens the results at once when the player skips the veil", async () => {
  await play(false);
  await drawVeil(false, 0);
  await play(true);
  await drawVeil(true, 0.1);
  expect(resultsOpened()).toBeNull();
  await act(async () => void skipGameEnd());
  expect(resultsOpened()).toBe("0xa-5");
});

it("leaves a match opened after its end on the map, for the player to open the results", async () => {
  await play(true);
  await drawVeil(true, 0);
  expect(saysTheResultsOpen()).toBe(false);
  expect(host.textContent).toContain(words.topBar.seeResults);
  expect(resultsOpened()).toBeNull();
});
