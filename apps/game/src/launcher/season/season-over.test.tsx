import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

const season = vi.hoisted(() => ({ over: true, winner: 3 as number | null, status: "Ended" as string | null }));

vi.mock("@/hooks/helpers/use-block-timestamp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/helpers/use-block-timestamp")>()),
  useNowSeconds: () => 0,
}));
vi.mock("@/runtime/world", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world")>()),
  getActiveGame: () => ({ chainId: "0x52" }),
}));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  configManager: {
    isGameOver: () => season.over,
    getActiveGameId: () => 7,
    raceWinner: () => season.winner,
  },
}));
vi.mock("@/shell/season-tab/finished-game", () => ({
  useFinishedGame: () =>
    season.status && { chainId: "0x52", game_id: 7, mode: "frontier", status: season.status, aspect_race: null },
}));

import { aspectName, type AspectId } from "@bibliothecadao/types";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { gameLayers } from "@/three/game-ui/game-layers";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { words } from "@/ui/design-system/kit/words";

import { SeasonOver } from "./season-over";

const MATCH = "/g/0x52/7/map";
const VICTORY = "/results/0x52-7?end";

beforeAll(giveTestPageAnInterfaceSurface);

let leave: (() => Promise<void>) | null = null;
afterEach(async () => {
  await leave?.();
  leave = null;
  Object.assign(season, { over: true, winner: 3, status: "Ended" });
  useSeasonEndingStore.setState({ gameId: null, phase: "playing" });
});

const Address = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-address>{`${pathname}${search}`}</output>
      <button data-back onClick={() => navigate(-1)} />
    </>
  );
};

const play = async () => {
  const page = document.body.appendChild(document.createElement("div"));
  const stopStanding = gameLayers.standIn(page);
  gameLayers.resize({ width: 390, height: 844 });
  const root = createRoot(page.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/play", MATCH]} initialIndex={1}>
          <Address />
          <Routes>
            <Route
              path="/g/*"
              element={
                <SeasonOver>
                  <p data-hud />
                </SeasonOver>
              }
            />
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  leave = async () => {
    await act(async () => root.unmount());
    stopStanding();
    page.remove();
  };
  const read = () => ({
    address: page.querySelector("[data-address]")!.textContent,
    hud: page.querySelector("[data-hud]") !== null,
    ending: page.querySelector("[data-season-ending]")?.textContent ?? null,
  });
  return { page, read };
};

it("leaves the HUD alone while the season runs", async () => {
  season.over = false;
  const { read } = await play();
  expect(read()).toEqual({ address: MATCH, hud: true, ending: null });
});

it("opens the victory place when a season nobody won is over, and Back never returns to the ended match", async () => {
  season.winner = null;
  const { page, read } = await play();
  expect(read()).toEqual({ address: VICTORY, hud: false, ending: null });
  await act(async () => page.querySelector<HTMLButtonElement>("[data-back]")!.click());
  expect(read().address).toBe("/play");
});

it("keeps the HUD until the directory says the season is over", async () => {
  for (const status of ["Live", null]) {
    season.status = status;
    const { read } = await play();
    expect(read()).toEqual({ address: MATCH, hud: true, ending: null });
    await leave!();
    leave = null;
  }
});

it("names the winner over the map, says the mist lifted as it breaks, and a press goes on to victory", async () => {
  useSeasonEndingStore.setState({ gameId: 7, phase: "mistHolds" });
  const { page, read } = await play();
  const won = `${aspectName(season.winner as AspectId).toUpperCase()}${words.recap.tookTheSeason}`;
  await vi.waitFor(() => expect(read()).toEqual({ address: MATCH, hud: false, ending: won }));
  await act(async () => useSeasonEndingStore.setState({ phase: "mistBreaks" }));
  await vi.waitFor(() => expect(read().ending).toBe(`${won}${words.seasonEndings.lifted}`));
  await act(async () => page.querySelector<HTMLButtonElement>(`button[aria-label="${words.continue}"]`)!.click());
  expect(read()).toEqual({ address: VICTORY, hud: false, ending: null });
});
