import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onChainClock } from "@/testing/chain-clock";
import { readsSettled } from "@/testing/settles";

const facts = vi.hoisted(() => ({
  race: false,
  viewer: null as string | null,
  status: "Ended",
}));
// The web: season-recap.test.tsx plays the recap in each app.
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => "web",
}));
const raceStore = vi.hoisted(() => ({
  get: (model: string) => (model === "RaceRules" && facts.race ? {} : undefined),
}));
vi.mock("@/hooks/helpers/use-native-facts", () => ({
  useNativeRevision: () => 0,
  useNativeSelection: (_models: unknown, select: (store: unknown) => unknown) => select(raceStore),
  useOptionalNativeSelection: (_models: unknown, _select: unknown, fallback: unknown) => fallback,
}));
vi.mock("@/hooks/context/game-context", () => ({
  useOptionalGame: () => null,
  useGame: () => ({
    setup: {
      store: raceStore,
    },
  }),
}));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-out", session: null }),
}));
vi.mock("@/runtime/world", async (importOriginal) => {
  const { ARCHIVED_SEASONS } = await import("./archive/archive");
  return {
    ...(await importOriginal<typeof import("@/runtime/world")>()),
    getActiveGame: () => ({ chainId: ARCHIVED_SEASONS[0]!.chainId }),
  };
});
vi.mock("@bibliothecadao/eternum", async (importOriginal) => {
  const original = await importOriginal<typeof import("@bibliothecadao/eternum")>();
  const { ARCHIVED_SEASONS } = await import("./archive/archive");
  return {
    ...original,
    configManager: {
      isGameOver: () => true,
      getActiveGameId: () => ARCHIVED_SEASONS[0]!.game_id,
      raceWinner: () => (facts.race ? 3 : null),
    },
  };
});
vi.mock("@/ui/features/frontier/board/season-board", async () => {
  const { ARCHIVED_SEASONS, archivedSeason } = await import("./archive/archive");
  const board = archivedSeason({ chainId: ARCHIVED_SEASONS[0]!.chainId, gameId: ARCHIVED_SEASONS[0]!.game_id })!.board;
  return {
    useFrontierBoard: (select: (state: { data: typeof board }) => unknown) => {
      if (facts.race) throw new Error("Race cannot read the sites-cleared board");
      return select({ data: board });
    },
    useSeasonViewer: () => facts.viewer,
  };
});
vi.mock("./finished-game", async () => {
  const { ARCHIVED_SEASONS } = await import("./archive/archive");
  const race = {
    finish_height: 10_000,
    season_days: 18,
    heights: { 1: 800, 2: 4_857, 3: 10_000, 4: 3_220 },
    triumph_percents: { 1: 200, 2: 200, 3: 50, 4: 200 },
    winner: 3,
  };
  return {
    useFinishedGame: () =>
      facts.race
        ? { ...ARCHIVED_SEASONS[0]!, status: facts.status, aspect_race: race, player_state: null }
        : ARCHIVED_SEASONS[0]!,
  };
});
vi.stubGlobal("fetch", (input: string | URL | Request) =>
  new URL(input instanceof Request ? input.url : String(input), "http://localhost").pathname.endsWith("/api/profiles")
    ? Promise.resolve(Response.json({ profiles: {} }))
    : Promise.resolve(new Response(null, { status: 404 })),
);
// A browser whose clipboard takes a PNG, so the recap's first step is Copy image.
vi.stubGlobal("ClipboardItem", { supports: (type: string) => type === "image/png" });
vi.stubGlobal("navigator", { ...navigator, clipboard: { write: async () => {} } });

import { aspectName } from "@bibliothecadao/types";

import { words } from "@/ui/design-system/kit/words";
import { setViewportWidth } from "../frame/test-viewport";
import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { ARCHIVED_SEASONS } from "./archive/archive";
import { SeasonOver } from "./season-over";

beforeEach(() => onChainClock(0));

const CANZI = "0x648174392d94df37bc7d59c3abf22116d20df16ddf0e380c5ff79aff86738c4";
let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  Object.assign(facts, { race: false, viewer: null, status: "Ended" });
  useSeasonEndingStore.setState({ gameId: null, phase: "playing" });
});

const open = async ({ viewer = CANZI as string | null, width = 1440, race = false, status = "Ended" } = {}) => {
  Object.assign(facts, { race, viewer, status });
  setViewportWidth(width);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SeasonOver withdraw={<button>Return principal</button>} unread={<p data-hud />} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await readsSettled(client);
  unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  return document.body;
};

const said = (page: Element) => page.textContent?.replace(/\s+/g, " ") ?? "";
/** The recap's row as drawn: an icon button's label, else its words with the step's number before them. */
const row = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLButtonElement>("[data-cover] button[data-kind]")].map(
    (button) => button.getAttribute("aria-label") ?? button.textContent,
  );

it("ends the season with the recap at once: Exit and its two steps to post", async () => {
  for (const width of [1440, 390]) {
    const page = await open({ width });
    expect(row(page)).toEqual(["Exit", "1Copy image", "2Post on X"]);
    await unmount!();
  }
});

it("covers an ended race with its result, the LORDS still to withdraw and Exit, asking for no board", async () => {
  const page = await open({ race: true });
  const recap = page.querySelector("[data-cover]")!;
  expect(recap.querySelector("h1")?.textContent).toBe(words.aspectPage.won(aspectName(3)));
  expect(said(recap)).toContain("Return principal");
  expect(row(page)).toEqual([words.exit]);
});

it("leaves the map standing until the directory says the race is over", async () => {
  const page = await open({ race: true, status: "Live" });
  expect(page.querySelector("[data-cover]")).toBeNull();
  expect(page.querySelector("[data-hud]")).not.toBeNull();
});

it("names the winner alone while the mist holds, says it lifted as it breaks, and a press goes on to the cards", async () => {
  const gameId = ARCHIVED_SEASONS[0]!.game_id;
  useSeasonEndingStore.setState({ gameId, phase: "mistHolds" });
  const page = await open({ race: true });
  const line = page.querySelector<HTMLElement>("[data-season-ending]")!;
  expect(said(line)).toBe(words.aspectPage.won(aspectName(3)));
  await act(async () => useSeasonEndingStore.setState({ phase: "mistBreaks" }));
  expect(said(line)).toBe(`${words.aspectPage.won(aspectName(3))}${words.seasonEndings.lifted}`);
  expect(page.querySelector("[data-cover]")).toBeNull();
  expect(page.querySelector("[data-hud]")).toBeNull();
  await act(async () => line.click());
  expect(page.querySelector("[data-season-ending]")).toBeNull();
  expect(page.querySelector("[data-cover] h1")?.textContent).toBe(words.aspectPage.won(aspectName(3)));
});
