import { SEASON_ONE_PLAYERS_PATH } from "@realms-world/identity";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { configManager, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { aspectName } from "@bibliothecadao/types";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { expiredRaceScenario, raceScenario } from "@/lab/game/race-scenario";
import { appQueryClient } from "@/runtime/query-client";
import { setActiveGame } from "@/runtime/world/store";
import { onChainClock } from "@/testing/chain-clock";
import { openMatchPage } from "@/testing/match-page";
import { words } from "@/ui/design-system/kit/words";

import { SeasonOver } from "./season-over";

const SEASON_ONE = "0x50524f44554354494f4e5f31386564363065633966633533656334";
const UNLISTED = "0x1ab";
const MATCH = "/g/lab/1/map";
const VICTORY = `/results/${SEASON_ONE}-1?end`;
const WON = `${aspectName(2).toUpperCase()}${words.recap.tookTheSeason}`;

beforeEach(() => {
  appQueryClient.clear();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const answers: Record<string, object> = {
      "/api/directory": { shard: null },
      "/api/directory/history": { games: [], next: null, failures: [] },
      [SEASON_ONE_PLAYERS_PATH]: { profiles: {}, own: null },
    };
    return answers[pathname] ? Response.json(answers[pathname]) : new Response(null, { status: 404 });
  });
});

let leave: (() => Promise<void>) | null = null;
afterEach(async () => {
  await leave?.();
  leave = null;
  useSeasonEndingStore.setState({ gameId: null, phase: "playing" });
  setBlockTimestampSource(null);
  vi.unstubAllGlobals();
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

const play = async ({ store, startsAt }: ReturnType<typeof raceScenario>, chainId = SEASON_ONE) => {
  onChainClock(startsAt);
  configManager.setActiveGame(1);
  configManager.setStore(store);
  setActiveGame({ chainId, gameId: 1, name: "Season 1" });
  const { page, web, close } = openMatchPage(390);
  const root = createRoot(web);
  await act(async () =>
    root.render(
      <QueryClientProvider client={appQueryClient}>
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
    close();
  };
  const read = () => ({
    address: page.querySelector("[data-address]")!.textContent,
    hud: page.querySelector("[data-hud]") !== null,
    ending: page.querySelector("[data-season-ending]")?.textContent ?? null,
  });
  return { page, read };
};

it("leaves the HUD alone while the season runs", async () => {
  const { read } = await play(raceScenario());
  expect(read()).toEqual({ address: MATCH, hud: true, ending: null });
});

it("opens the victory place when nobody won the season, and Back never returns to the ended match", async () => {
  const { page, read } = await play(expiredRaceScenario());
  await vi.waitFor(() => expect(read()).toEqual({ address: VICTORY, hud: false, ending: null }));
  await act(async () => page.querySelector<HTMLButtonElement>("[data-back]")!.click());
  expect(read().address).toBe("/play");
});

it("keeps the HUD while no list holds the ended season", async () => {
  const { read } = await play(expiredRaceScenario(), UNLISTED);
  await vi.waitFor(() => expect(appQueryClient.isFetching()).toBe(0));
  expect(read()).toEqual({ address: MATCH, hud: true, ending: null });
});

it("names the winner over the map, says the mist lifted as it breaks, and a press goes on to victory", async () => {
  useSeasonEndingStore.setState({ gameId: 1, phase: "mistHolds" });
  const { read } = await play(raceScenario(true));
  await vi.waitFor(() => expect(read()).toEqual({ address: MATCH, hud: false, ending: WON }));
  await act(async () => useSeasonEndingStore.setState({ phase: "mistBreaks" }));
  await vi.waitFor(() => expect(read().ending).toBe(`${WON}${words.seasonEndings.lifted}`));
  await act(async () => {
    document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
  });
  await vi.waitFor(() => expect(read()).toEqual({ address: VICTORY, hud: false, ending: null }));
});
