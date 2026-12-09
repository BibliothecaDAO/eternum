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
    configManager: { isGameOver: () => true, getActiveGameId: () => ARCHIVED_SEASONS[0]!.game_id },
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
  return { useFinishedGame: () => ARCHIVED_SEASONS[0]! };
});
// Identity answers for the players the recap names; nothing else on the page answers.
vi.stubGlobal("fetch", (input: string | URL | Request) =>
  new URL(input instanceof Request ? input.url : String(input), "http://localhost").pathname.endsWith("/api/profiles")
    ? Promise.resolve(Response.json({ profiles: {} }))
    : new Promise<Response>(() => {}),
);
// A browser whose clipboard takes a PNG, so the recap's first step is Copy image.
vi.stubGlobal("ClipboardItem", { supports: (type: string) => type === "image/png" });
vi.stubGlobal("navigator", { ...navigator, clipboard: { write: async () => {} } });

vi.mock("@/ui/features/frontier/aspect/aspect-page", () => ({
  FrontierAspectPage: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Close race board</button>,
}));

import { setViewportWidth } from "../frame/test-viewport";
import { SeasonOver } from "./season-over";

beforeEach(() => onChainClock(0));

const CANZI = "0x648174392d94df37bc7d59c3abf22116d20df16ddf0e380c5ff79aff86738c4";
let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  Object.assign(facts, { race: false, viewer: null });
});

const open = async ({ viewer = CANZI as string | null, width = 1440, race = false } = {}) => {
  Object.assign(facts, { race, viewer });
  setViewportWidth(width);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const client = new QueryClient();
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <SeasonOver withdraw={<button>Return principal</button>} />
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
  [...page.querySelectorAll<HTMLButtonElement>(".season-recap button[data-kind]")].map(
    (button) => button.getAttribute("aria-label") ?? button.textContent,
  );

it("ends the season with the recap at once: Exit and its two steps to post", async () => {
  for (const width of [1440, 390]) {
    const page = await open({ width });
    expect(row(page)).toEqual(["Exit", "1Copy image", "2Post on X"]);
    await unmount!();
  }
});

it("opens the native race board and preserves principal return without requesting the old ranking", async () => {
  const page = await open({ race: true });
  expect(page.querySelector("[data-race-ended]")).not.toBeNull();
  expect(said(page)).toContain("Return principal");
  expect(page.querySelector(".season-recap")).toBeNull();
  await act(async () =>
    [...page.querySelectorAll("button")].find((button) => button.textContent === "Close race board")!.click(),
  );
  expect(page.querySelector("[data-race-ended]")).toBeNull();
});
