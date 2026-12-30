import { configManager, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { setActiveGame } from "@/runtime/world";
import { SeasonOver } from "@/launcher/season/season-over";
import { ChatConnection } from "@/shell/chat/app-chat";
import { stateSettles } from "@/testing/settles";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { loadOpening, skipTutorial, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, vi } from "vitest";

import { openMatchPage, sizeMatchPage } from "../match-page";
import type { LabScenario } from "./facts";
import { labGameProfile } from "./fixture-game";
import { sellingFragments } from "./fragments-fixture";
import { LabGame } from "./lab-game";
import { openLabShard } from "./lab-shard";

export const SEASON_PAGE = "[data-season-board]";

export const pinChainTicks = (seconds: number) =>
  useBlockTimestampStore.setState(
    Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(useBlockTimestampStore.getInitialState()),
        currentBlockTimestamp: { value: seconds, enumerable: true },
        currentDefaultTick: { value: seconds, enumerable: true },
        currentArmiesTick: { value: seconds, enumerable: true },
      },
    ) as ReturnType<typeof useBlockTimestampStore.getInitialState>,
    true,
  );

export const viewport = (() => {
  let width = 1440;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity) <= width;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
  }));
  return {
    set: (next: number) => {
      width = next;
      sizeMatchPage(next);
      listeners.forEach((listener) => listener());
    },
  };
})();

export let host: HTMLDivElement;
export let root: Root;
export let shownStore: NativeFactStore;

export const keepStore = (store: NativeFactStore) => {
  shownStore = store;
};

let matchPage: ReturnType<typeof openMatchPage>;

export const remountRoot = () => {
  root = createRoot(matchPage.web);
};

const startUrl = window.location.href;

export const playFrontierHud = () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    window.history.replaceState(null, "", startUrl);
    localStorage.clear();
    useOpeningStore.setState(useOpeningStore.getInitialState(), true);
    await openLabShard();
    setActiveGame(labGameProfile());
    useUIStore.setState({ showBlankOverlay: false });
    await loadOpening(null);
    await skipTutorial();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ blocked: [], version: 0 }), { status: 200 })),
    );
    viewport.set(1440);
    setBlockTimestampSource(() => 350);
    matchPage = openMatchPage(1440);
    host = matchPage.page;
    remountRoot();
  });

  afterEach(async () => {
    act(() => root.unmount());
    matchPage.close();
    setBlockTimestampSource(null);
    useBlockTimestampStore.setState(useBlockTimestampStore.getInitialState(), true);
    await historySettles();
    vi.useRealTimers();
  });
};

export const renderHud = () =>
  act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ChatConnection />
          <LabGame mode="frontier" facts={(store) => sellingFragments(store)}>
            {(store) => {
              shownStore = store;
              return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
            }}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );

export const renderHudOn = async (scenario: LabScenario, view: "map" | "hex" = "map") => {
  const { store, player, startsAt, opensOn } = scenario;
  store.setSnapshot({ gameId: 1, actor: player, timestamp: startsAt, complete: true });
  configManager.setActiveGame(1);
  setActiveGame({ chainId: "0x1ab9", gameId: 1, name: "0x1ab9" });
  configManager.setStore(store);
  setBlockTimestampSource(() => startsAt);
  pinChainTicks(startsAt);
  useAccountStore.setState({ account: { address: player } as never });
  window.history.replaceState(null, "", `/g/0x1ab9/1/${view}?col=${opensOn.col}&row=${opensOn.row}`);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: player } as never}>
            <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />
          </GameProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
};

export const hudPartsDrawn = (drawn: ReadonlyMap<string, number>) => ({
  root: drawn.has("FrontierHud"),
  body: drawn.has("FrontierHudBodyView"),
});

export const closeIn = (within: ParentNode) =>
  [...within.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.getAttribute("aria-label") === wordTable.close,
  ) ?? null;

export const historySettles = async () => {
  let movesBefore: number;
  do {
    movesBefore = historyMoves;
    await act(() => vi.advanceTimersByTimeAsync(0));
    await stateSettles(() => expect(stepsBackUntraversed, "steps back not yet traversed").toBe(0));
  } while (historyMoves !== movesBefore);
};
let stepsBackUntraversed = 0;
let historyMoves = 0;
const browserBack = window.history.back.bind(window.history);
window.history.back = () => {
  stepsBackUntraversed += 1;
  historyMoves += 1;
  browserBack();
};
window.addEventListener("popstate", () => {
  stepsBackUntraversed -= 1;
  historyMoves += 1;
});
const browserPushState = window.history.pushState.bind(window.history);
window.history.pushState = (...entry) => {
  expect(stepsBackUntraversed, "a press pushes a page while a step back it would cancel is under way").toBe(0);
  historyMoves += 1;
  browserPushState(...entry);
};

export const shownIn = async (selector: string) => {
  await vi.waitFor(() => expect(document.querySelector(selector), selector).not.toBeNull());
  return document.querySelector<HTMLElement>(selector)!;
};

export const wireRow = (row: unknown) =>
  JSON.parse(JSON.stringify(row, (_, field) => (typeof field === "bigint" ? String(field) : field)));

export const standing = (key: string, realmId: number, category: number) => ({
  model: "Building",
  key,
  value: {
    game_id: 1,
    structure_id: String(realmId),
    inner_col: 11,
    inner_row: 10,
    category,
    paused: false,
    labor_paid: "0",
  },
});
